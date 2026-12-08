/**
 * GLB inspector.
 *
 * Reads the glTF JSON chunk of a GLB and derives the geometry facts the
 * handoff layer promises: triangle/vertex counts, world-space bounding box,
 * pivot offset, UV/normal presence, and material coverage.
 *
 * This replaces two weaker implementations:
 *  - `meshValidation()` in /api/scene/generate, which returned hardcoded
 *    "planned" placeholders for every check.
 *  - `validateGlbUrl()` in interpret-pipeline.ts, which only counted indexed
 *    primitives and silently skipped the triangle check whenever the JSON
 *    chunk overflowed its fixed 32KB range request.
 *
 * Split into a pure buffer parser (easy to unit test) and a thin URL fetcher.
 */

const GLB_MAGIC = 0x46546c67; // 'glTF' little-endian
const CHUNK_JSON = 0x4e4f534a; // 'JSON' little-endian
const CHUNK_BIN = 0x004e4942; // 'BIN\0' little-endian

/** Placeholder route returns ~120 bytes; real provider meshes are ≥ 2KB. */
export const MIN_GLB_BYTES = 2048;

/** A mesh under this many triangles is a degenerate provider placeholder. */
export const DEGENERATE_TRIANGLE_LIMIT = 50;

/** Initial range request. Covers the JSON chunk of most assets in one round trip. */
const INITIAL_RANGE_BYTES = 65_536;

/** Hard ceiling on JSON chunk re-fetch, so a hostile header cannot exhaust memory. */
const MAX_JSON_CHUNK_BYTES = 8 * 1024 * 1024;

export type Vec3 = [number, number, number];

export type GlbBounds = {
  min: Vec3;
  max: Vec3;
  size: Vec3;
  center: Vec3;
  /** Largest dimension, in glTF units (metres, per spec). */
  maxDimension: number;
};

export type GlbGeometry = {
  triangles: number;
  vertices: number;
  meshes: number;
  primitives: number;
  nodes: number;
  materials: number;
  textures: number;
  hasUvs: boolean;
  hasNormals: boolean;
  hasVertexColors: boolean;
  /** Null when no POSITION accessor exposed min/max (rare; spec requires it). */
  bounds: GlbBounds | null;
  /**
   * Bounding-box centre distance from the origin, as a fraction of the
   * largest dimension. ~0 means the pivot sits at the model centre.
   */
  pivotOffsetRatio: number | null;
  /** True when the model rests on or above y=0 within a small tolerance. */
  restsOnGround: boolean | null;
  /**
   * Lowest Y coordinate divided by model height (negative means sunk below y=0,
   * e.g. -0.50 for a centred model; ~0 means resting on the y=0 floor plane).
   */
  originGroundOffsetRatio?: number | null;
  /** Total GLB file size in bytes (from header/range metadata when available). */
  fileSizeBytes?: number;
  /**
   * Longest pixel side across embedded textures whose image headers were readable.
   * Null when no embedded images exist or when only a leading JSON range slice
   * was fetched without the binary chunk.
   */
  maxTexturePx?: number | null;
  /** True if the glTF declares EXT_texture_webp or embeds a WebP image. */
  usesWebpTextures?: boolean;
  compression: "draco" | "meshopt" | "none";
};

export type GlbInspection = {
  ok: boolean;
  /** Null when ok; a short human-readable failure otherwise. */
  reason: string | null;
  sizeBytes: number;
  /** Null when the JSON chunk could not be parsed at all. */
  geometry: GlbGeometry | null;
};

type Gltf = {
  scenes?: Array<{ nodes?: number[] }>;
  scene?: number;
  nodes?: Array<{
    mesh?: number;
    children?: number[];
    matrix?: number[];
    translation?: number[];
    rotation?: number[];
    scale?: number[];
  }>;
  meshes?: Array<{
    primitives?: Array<{
      indices?: number;
      mode?: number;
      material?: number;
      attributes?: Record<string, number>;
    }>;
  }>;
  accessors?: Array<{ count?: number; min?: number[]; max?: number[] }>;
  bufferViews?: Array<{ buffer?: number; byteOffset?: number; byteLength?: number }>;
  images?: Array<{ bufferView?: number; mimeType?: string; uri?: string }>;
  materials?: unknown[];
  textures?: unknown[];
  extensionsUsed?: string[];
};

type Mat4 = number[]; // column-major, 16 entries, per glTF spec

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) {
        sum += a[k * 4 + row] * b[col * 4 + k];
      }
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

/** Compose a node's local matrix from either `matrix` or its TRS properties. */
function localMatrix(node: NonNullable<Gltf["nodes"]>[number]): Mat4 {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) {
    return [...node.matrix];
  }

  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];

  // Quaternion -> rotation matrix, then scale each basis column.
  const x2 = qx + qx;
  const y2 = qy + qy;
  const z2 = qz + qz;
  const xx = qx * x2;
  const xy = qx * y2;
  const xz = qx * z2;
  const yy = qy * y2;
  const yz = qy * z2;
  const zz = qz * z2;
  const wx = qw * x2;
  const wy = qw * y2;
  const wz = qw * z2;

  return [
    (1 - (yy + zz)) * sx,
    (xy + wz) * sx,
    (xz - wy) * sx,
    0,
    (xy - wz) * sy,
    (1 - (xx + zz)) * sy,
    (yz + wx) * sy,
    0,
    (xz + wy) * sz,
    (yz - wx) * sz,
    (1 - (xx + yy)) * sz,
    0,
    tx,
    ty,
    tz,
    1
  ];
}

function transformPoint(m: Mat4, p: Vec3): Vec3 {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
  ];
}

/**
 * Triangle count for a primitive, honouring the topology mode.
 * Modes 0-3 are points/lines and contribute no triangles.
 */
function trianglesForMode(mode: number, count: number): number {
  if (count <= 0) return 0;
  switch (mode) {
    case 4: // TRIANGLES
      return Math.floor(count / 3);
    case 5: // TRIANGLE_STRIP
    case 6: // TRIANGLE_FAN
      return Math.max(0, count - 2);
    default:
      return 0;
  }
}

/**
 * Parse a GLB buffer. `declaredSize` lets a caller pass the true total file
 * size when `bytes` holds only a leading range slice.
 */
export function inspectGlbBuffer(bytes: Uint8Array, declaredSize?: number): GlbInspection {
  const sizeBytes = declaredSize && declaredSize > 0 ? declaredSize : bytes.byteLength;

  if (bytes.byteLength < 12) {
    return { ok: false, reason: "Truncated GLB header", sizeBytes, geometry: null };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (view.getUint32(0, true) !== GLB_MAGIC) {
    return { ok: false, reason: "Not a valid GLB (magic mismatch)", sizeBytes, geometry: null };
  }

  if (sizeBytes < MIN_GLB_BYTES) {
    return { ok: false, reason: `File too small (${sizeBytes} bytes)`, sizeBytes, geometry: null };
  }

  if (bytes.byteLength < 20) {
    return { ok: false, reason: "Truncated GLB chunk header", sizeBytes, geometry: null };
  }

  const jsonLength = view.getUint32(12, true);
  const chunkType = view.getUint32(16, true);

  if (chunkType !== CHUNK_JSON) {
    return { ok: false, reason: "First GLB chunk is not JSON", sizeBytes, geometry: null };
  }

  if (jsonLength <= 0 || jsonLength > MAX_JSON_CHUNK_BYTES) {
    return { ok: false, reason: "Implausible JSON chunk length", sizeBytes, geometry: null };
  }

  if (bytes.byteLength < 20 + jsonLength) {
    // Caller only holds a partial range; it must widen the request and retry.
    return { ok: false, reason: "json_chunk_truncated", sizeBytes, geometry: null };
  }

  let gltf: Gltf;
  try {
    const json = new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength));
    gltf = JSON.parse(json) as Gltf;
  } catch {
    return { ok: false, reason: "Unparseable glTF JSON chunk", sizeBytes, geometry: null };
  }

  const binChunk = readBinChunkSlice(bytes, view, 20 + jsonLength);
  const geometry = readGeometry(gltf, sizeBytes, binChunk);

  if (geometry.triangles > 0 && geometry.triangles < DEGENERATE_TRIANGLE_LIMIT) {
    return {
      ok: false,
      reason: `Degenerate mesh (${geometry.triangles} triangles)`,
      sizeBytes,
      geometry
    };
  }

  if (geometry.triangles === 0) {
    return { ok: false, reason: "No triangles in mesh", sizeBytes, geometry };
  }

  return { ok: true, reason: null, sizeBytes, geometry };
}

function readGeometry(gltf: Gltf, sizeBytes: number, binChunk: Uint8Array | null): GlbGeometry {
  const accessors = gltf.accessors ?? [];
  const meshes = gltf.meshes ?? [];
  const nodes = gltf.nodes ?? [];

  let triangles = 0;
  let vertices = 0;
  let primitives = 0;
  let hasUvs = false;
  let hasNormals = false;
  let hasVertexColors = false;

  for (const mesh of meshes) {
    for (const prim of mesh.primitives ?? []) {
      primitives += 1;
      const mode = typeof prim.mode === "number" ? prim.mode : 4; // default TRIANGLES
      const attributes = prim.attributes ?? {};

      const positionCount = accessors[attributes.POSITION ?? -1]?.count ?? 0;
      vertices += positionCount;

      // Indexed primitives count via the index accessor; non-indexed ones fall
      // back to the POSITION count. The previous implementation dropped the
      // non-indexed case entirely and reported zero triangles.
      const indexCount =
        typeof prim.indices === "number" ? (accessors[prim.indices]?.count ?? 0) : positionCount;
      triangles += trianglesForMode(mode, indexCount);

      if (attributes.TEXCOORD_0 !== undefined) hasUvs = true;
      if (attributes.NORMAL !== undefined) hasNormals = true;
      if (attributes.COLOR_0 !== undefined) hasVertexColors = true;
    }
  }

  const bounds = computeBounds(gltf, nodes, meshes, accessors);
  const extensions = gltf.extensionsUsed ?? [];
  const { maxTexturePx, usesWebpTextures } = inspectImages(gltf, extensions, binChunk);

  return {
    triangles,
    vertices,
    meshes: meshes.length,
    primitives,
    nodes: nodes.length,
    materials: (gltf.materials ?? []).length,
    textures: (gltf.textures ?? []).length,
    hasUvs,
    hasNormals,
    hasVertexColors,
    bounds,
    pivotOffsetRatio: bounds ? pivotOffsetRatio(bounds) : null,
    restsOnGround: bounds ? Math.abs(bounds.min[1]) <= bounds.maxDimension * 0.02 : null,
    originGroundOffsetRatio:
      bounds && bounds.size[1] > 0 ? bounds.min[1] / bounds.size[1] : null,
    fileSizeBytes: sizeBytes,
    maxTexturePx,
    usesWebpTextures,
    compression: extensions.includes("KHR_draco_mesh_compression")
      ? "draco"
      : extensions.includes("EXT_meshopt_compression")
        ? "meshopt"
        : "none"
  };
}

function readBinChunkSlice(
  bytes: Uint8Array,
  view: DataView,
  binHeaderOffset: number
): Uint8Array | null {
  if (bytes.byteLength < binHeaderOffset + 8) return null;
  const binLength = view.getUint32(binHeaderOffset, true);
  const binType = view.getUint32(binHeaderOffset + 4, true);
  if (binType !== CHUNK_BIN || binLength <= 0) return null;
  const start = binHeaderOffset + 8;
  const end = Math.min(bytes.byteLength, start + binLength);
  return end > start ? bytes.subarray(start, end) : null;
}

function inspectImages(
  gltf: Gltf,
  extensions: string[],
  binChunk: Uint8Array | null
): { maxTexturePx: number | null; usesWebpTextures: boolean } {
  const images = gltf.images ?? [];
  const bufferViews = gltf.bufferViews ?? [];

  let usesWebpTextures = extensions.includes("EXT_texture_webp");
  let maxTexturePx: number | null = null;

  for (const img of images) {
    if (
      img.mimeType?.toLowerCase() === "image/webp" ||
      img.uri?.toLowerCase().startsWith("data:image/webp")
    ) {
      usesWebpTextures = true;
    }

    let imgBytes: Uint8Array | null = null;
    if (typeof img.bufferView === "number" && binChunk) {
      const bv = bufferViews[img.bufferView];
      if (bv && typeof bv.byteLength === "number" && bv.byteLength > 0) {
        const offset = bv.byteOffset ?? 0;
        if (offset >= 0 && offset < binChunk.byteLength) {
          const end = Math.min(binChunk.byteLength, offset + bv.byteLength);
          imgBytes = binChunk.subarray(offset, end);
        }
      }
    } else if (typeof img.uri === "string" && img.uri.startsWith("data:")) {
      imgBytes = decodeDataUriBytes(img.uri);
    }

    if (!imgBytes) continue;
    const dims = parseImageDimensions(imgBytes);
    if (dims) {
      const longest = Math.max(dims[0], dims[1]);
      if (maxTexturePx === null || longest > maxTexturePx) {
        maxTexturePx = longest;
      }
    }
  }

  return { maxTexturePx, usesWebpTextures };
}

function decodeDataUriBytes(uri: string): Uint8Array | null {
  const comma = uri.indexOf(",");
  if (comma < 0) return null;
  const header = uri.slice(0, comma).toLowerCase();
  if (!header.includes(";base64")) return null;
  // Image headers fit inside the first few KB; cap decoding for speed.
  const b64 = uri.slice(comma + 1, comma + 1 + 65_536);
  try {
    if (typeof Buffer !== "undefined") {
      return new Uint8Array(Buffer.from(b64, "base64"));
    }
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

/** Parse width/height from PNG, JPEG, or WebP headers without external deps. */
export function parseImageDimensions(bytes: Uint8Array): [number, number] | null {
  if (bytes.byteLength < 11) return null;

  // PNG: 8-byte signature + IHDR chunk (width at 16, height at 20, big-endian).
  if (
    bytes.byteLength >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    return width > 0 && height > 0 ? [width, height] : null;
  }

  // WebP: RIFF....WEBP followed by VP8X, VP8 , or VP8L chunk.
  if (
    bytes.byteLength >= 25 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    const fourcc = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (fourcc === "VP8X" && bytes.byteLength >= 30) {
      const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return width > 0 && height > 0 ? [width, height] : null;
    }
    if (fourcc === "VP8 " && bytes.byteLength >= 30) {
      if (bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
        const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
        const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
        return width > 0 && height > 0 ? [width, height] : null;
      }
    }
    if (fourcc === "VP8L" && bytes.byteLength >= 25 && bytes[20] === 0x2f) {
      const bits =
        bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >>> 14) & 0x3fff) + 1;
      return width > 0 && height > 0 ? [width, height] : null;
    }
  }

  // JPEG: SOI (FF D8) then marker scan until SOF0..SOF15 (excluding DHT/DAC/JPG).
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 <= bytes.byteLength) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      while (offset < bytes.byteLength && bytes[offset] === 0xff) {
        offset += 1;
      }
      if (offset >= bytes.byteLength) break;
      const marker = bytes[offset];
      offset += 1;

      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
      if (offset + 2 > bytes.byteLength) break;

      const segLen = (bytes[offset] << 8) | bytes[offset + 1];
      if (segLen < 2) break;

      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 <= bytes.byteLength) {
        const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
        const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
        return width > 0 && height > 0 ? [width, height] : null;
      }

      offset += segLen;
    }
  }

  return null;
}

/**
 * World-space bounds: walk the node hierarchy so parent transforms are applied.
 * Taking accessor min/max alone would report local-space numbers and make unit
 * inference wrong for any scaled or nested asset.
 */
function computeBounds(
  gltf: Gltf,
  nodes: NonNullable<Gltf["nodes"]>,
  meshes: NonNullable<Gltf["meshes"]>,
  accessors: NonNullable<Gltf["accessors"]>
): GlbBounds | null {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  let found = false;

  const visit = (nodeIndex: number, parent: Mat4, depth: number) => {
    const node = nodes[nodeIndex];
    if (!node || depth > 64) return; // depth guard against cyclic node graphs

    const world = multiply(parent, localMatrix(node));

    if (typeof node.mesh === "number") {
      for (const prim of meshes[node.mesh]?.primitives ?? []) {
        const accessor = accessors[prim.attributes?.POSITION ?? -1];
        if (!accessor?.min || !accessor?.max) continue;
        if (accessor.min.length < 3 || accessor.max.length < 3) continue;

        const [ax, ay, az] = accessor.min as Vec3;
        const [bx, by, bz] = accessor.max as Vec3;

        // Transform all 8 corners: rotation can swing the extents outward.
        for (const corner of [
          [ax, ay, az],
          [bx, ay, az],
          [ax, by, az],
          [ax, ay, bz],
          [bx, by, az],
          [bx, ay, bz],
          [ax, by, bz],
          [bx, by, bz]
        ] as Vec3[]) {
          const p = transformPoint(world, corner);
          for (let i = 0; i < 3; i += 1) {
            if (p[i] < min[i]) min[i] = p[i];
            if (p[i] > max[i]) max[i] = p[i];
          }
          found = true;
        }
      }
    }

    for (const child of node.children ?? []) {
      visit(child, world, depth + 1);
    }
  };

  const sceneIndex = typeof gltf.scene === "number" ? gltf.scene : 0;
  const roots = gltf.scenes?.[sceneIndex]?.nodes ?? nodes.map((_, index) => index);
  for (const root of roots) {
    visit(root, IDENTITY, 0);
  }

  if (!found) return null;

  const size: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];

  return {
    min,
    max,
    size,
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    maxDimension: Math.max(size[0], size[1], size[2])
  };
}

function pivotOffsetRatio(bounds: GlbBounds): number | null {
  if (bounds.maxDimension <= 0) return null;
  const [cx, cy, cz] = bounds.center;
  return Math.sqrt(cx * cx + cy * cy + cz * cz) / bounds.maxDimension;
}

/**
 * Fetch just enough of a remote GLB to inspect it.
 *
 * Issues a ranged request first, then widens it once if the JSON chunk turned
 * out to be larger than the initial window.
 */
export async function inspectGlbUrl(
  url: string,
  options: {
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    /** Extra request headers, e.g. provider auth for gated model hosts. */
    headers?: Record<string, string>;
  } = {}
): Promise<GlbInspection> {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const doFetch = options.fetchImpl ?? fetch;
  const extraHeaders = options.headers ?? {};

  // Our own placeholder route is intentionally tiny; never treat it as a mesh.
  if (url.startsWith("/api/3d/placeholder") || url.includes("/placeholder?")) {
    return { ok: false, reason: "Placeholder URL", sizeBytes: 0, geometry: null };
  }

  const read = async (upTo: number) => {
    const res = await doFetch(url, {
      headers: { Range: `bytes=0-${upTo - 1}`, ...extraHeaders },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok && res.status !== 206) {
      throw new Error(`HTTP ${res.status}`);
    }
    const contentRange = res.headers.get("content-range");
    const totalFromRange = contentRange?.match(/\/(\d+)$/)?.[1];
    const declaredSize = totalFromRange
      ? Number(totalFromRange)
      : Number(res.headers.get("content-length") ?? 0);
    return {
      bytes: new Uint8Array(await res.arrayBuffer()),
      declaredSize
    };
  };

  try {
    const first = await read(INITIAL_RANGE_BYTES);
    const initial = inspectGlbBuffer(first.bytes, first.declaredSize);

    if (initial.reason !== "json_chunk_truncated") {
      return initial;
    }

    // The JSON chunk overran the first window. Re-request exactly enough.
    const view = new DataView(
      first.bytes.buffer,
      first.bytes.byteOffset,
      first.bytes.byteLength
    );
    const needed = 20 + view.getUint32(12, true);
    if (needed > MAX_JSON_CHUNK_BYTES) {
      return {
        ok: false,
        reason: "glTF JSON chunk exceeds inspection limit",
        sizeBytes: first.declaredSize || first.bytes.byteLength,
        geometry: null
      };
    }

    const second = await read(needed);
    return inspectGlbBuffer(second.bytes, second.declaredSize || first.declaredSize);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: message.slice(0, 120), sizeBytes: 0, geometry: null };
  }
}

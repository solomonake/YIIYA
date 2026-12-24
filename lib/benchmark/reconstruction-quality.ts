/**
 * Reconstruction-quality metrics computed from real GLB bytes and, when a
 * reference photo is supplied, from decoded triangles. Photo fidelity stays
 * unassessed: silhouette scores here are uncalibrated diagnostics.
 */
import { createHash } from "node:crypto";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import sharp from "sharp";
import { inspectGlbBuffer, type GlbInspection } from "@/lib/scene/glb-inspect";
import { evaluateQualityReward, type QualityReward } from "@/lib/scene/quality-reward";
import { assessGlb, type AcceptanceReceipt } from "@/lib/scene/asset-acceptance";
import { silhouetteMetrics } from "../../services/object_capture_worker/silhouette-metrics.mjs";

export const SILHOUETTE_EVALUATOR = "uncalibrated-axis-silhouette-v1";
export const DARK_MASK_THRESHOLDS = [16, 32, 48] as const;
export const AXIS_VIEWS = ["+z", "-z", "+x", "-x", "+y", "-y"] as const;
export type AxisView = (typeof AXIS_VIEWS)[number];

export type Triangle = Float32Array; // xyz xyz xyz

export type SilhouetteViewScore = {
  view: AxisView;
  iou: number | null;
  precision: number | null;
  recall: number | null;
  eligible: boolean;
  reference_pixels: number;
  candidate_pixels: number;
};

export type SilhouetteDiagnostic = {
  evaluator: typeof SILHOUETTE_EVALUATOR;
  threshold: number;
  alignment: "uniform-bbox";
  photo_fidelity: "not_assessed";
  views: SilhouetteViewScore[];
  median_iou: number | null;
  best_iou: number | null;
};

export type GeometryDetail = {
  decoded_triangles: number;
  degenerate_triangles: number;
  finite: boolean;
};

export type ReconstructionScore = {
  sha256: string;
  sizeBytes: number;
  inspection: GlbInspection;
  quality: QualityReward;
  acceptance: AcceptanceReceipt;
  geometry: GeometryDetail | null;
  silhouette: SilhouetteDiagnostic | null;
  scoring_seconds: number;
};

type Mat4 = number[];

let ioPromise: Promise<NodeIO> | null = null;

async function getIO(): Promise<NodeIO> {
  if (!ioPromise) {
    ioPromise = (async () => {
      const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
      const deps: Record<string, unknown> = {};
      try {
        const draco3d = (await import("draco3dgltf")).default;
        deps["draco3d.decoder"] = await draco3d.createDecoderModule();
      } catch {
        // Uncompressed GLBs still decode when Draco is unavailable.
      }
      try {
        const { MeshoptDecoder } = await import("meshoptimizer");
        await MeshoptDecoder.ready;
        deps["meshopt.decoder"] = MeshoptDecoder;
      } catch {
        // Uncompressed GLBs still decode when meshopt is unavailable.
      }
      return io.registerDependencies(deps as Parameters<NodeIO["registerDependencies"]>[0]);
    })();
  }
  return ioPromise;
}

function transformPoint(m: Mat4, p: [number, number, number]): [number, number, number] {
  const [x, y, z] = p;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14]
  ];
}

export async function decodeWorldTriangles(glb: Uint8Array): Promise<Triangle[]> {
  const io = await getIO();
  const doc = await io.readBinary(glb);
  const triangles: Triangle[] = [];
  const visit = (node: ReturnType<ReturnType<typeof doc.getRoot>["listNodes"]>[number]) => {
    const mesh = node.getMesh();
    if (!mesh) return;
    const world = node.getWorldMatrix() as unknown as Mat4;
    for (const prim of mesh.listPrimitives()) {
      const mode = prim.getMode();
      if (mode !== 4 && mode !== undefined && mode !== null) continue;
      const pos = prim.getAttribute("POSITION");
      if (!pos) continue;
      const indices = prim.getIndices();
      const count = pos.getCount();
      const idxCount = indices ? indices.getCount() : count;
      const read = (i: number): [number, number, number] => {
        const p: [number, number, number] = [0, 0, 0];
        pos.getElement(i, p);
        return transformPoint(world, p);
      };
      for (let i = 0; i + 2 < idxCount; i += 3) {
        const a = read(indices ? indices.getScalar(i) : i);
        const b = read(indices ? indices.getScalar(i + 1) : i + 1);
        const c = read(indices ? indices.getScalar(i + 2) : i + 2);
        triangles.push(Float32Array.of(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]));
      }
    }
  };
  for (const scene of doc.getRoot().listScenes()) {
    const walk = (node: ReturnType<ReturnType<typeof doc.getRoot>["listNodes"]>[number]) => {
      visit(node);
      for (const child of node.listChildren()) walk(child);
    };
    for (const child of scene.listChildren()) walk(child);
  }
  return triangles;
}

export function measureGeometry(triangles: Triangle[]): GeometryDetail {
  let degenerate = 0;
  let finite = true;
  for (const t of triangles) {
    if (!Array.from(t).every(Number.isFinite)) {
      finite = false;
      degenerate++;
      continue;
    }
    const abx = t[3] - t[0], aby = t[4] - t[1], abz = t[5] - t[2];
    const acx = t[6] - t[0], acy = t[7] - t[1], acz = t[8] - t[2];
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    if (cx * cx + cy * cy + cz * cz <= 1e-18) degenerate++;
  }
  return { decoded_triangles: triangles.length, degenerate_triangles: degenerate, finite };
}

export function darkBackgroundMask(
  rgba: Uint8Array | Buffer,
  width: number,
  height: number,
  threshold: number
): Uint8Array {
  if (rgba.length < width * height * 4) throw new Error("RGBA buffer is smaller than the image");
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) {
    const o = i * 4;
    mask[i] = Math.max(rgba[o], rgba[o + 1], rgba[o + 2]) > threshold ? 1 : 0;
  }
  return mask;
}

function maskBounds(mask: Uint8Array, width: number, height: number) {
  let left = width, right = -1, top = height, bottom = -1, count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue;
      count++;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return { left, right, top, bottom, count };
}

function projectVertex(t: Triangle, i: number, view: AxisView): [number, number] {
  const x = t[i], y = t[i + 1], z = t[i + 2];
  switch (view) {
    case "+z": return [x, y];
    case "-z": return [-x, y];
    case "+x": return [-z, y];
    case "-x": return [z, y];
    case "+y": return [x, -z];
    case "-y": return [x, z];
  }
}

function projectedBounds(triangles: Triangle[], view: AxisView) {
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const t of triangles) {
    for (const i of [0, 3, 6]) {
      const [u, v] = projectVertex(t, i, view);
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
  }
  return { minU, maxU, minV, maxV };
}

function fillTriangle(
  mask: Uint8Array,
  width: number,
  height: number,
  ax: number, ay: number,
  bx: number, by: number,
  cx: number, cy: number
) {
  const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  if (Math.abs(area) < 1e-9) return;
  const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx)));
  const right = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx)));
  const top = Math.max(0, Math.ceil(Math.min(ay, by, cy)));
  const bottom = Math.min(height - 1, Math.floor(Math.max(ay, by, cy)));
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      if (mask[y * width + x]) continue;
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / area;
      const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / area;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) mask[y * width + x] = 1;
    }
  }
}

export function rasterizeAlignedSilhouette(
  triangles: Triangle[],
  view: AxisView,
  reference: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const candidate = new Uint8Array(width * height);
  const ref = maskBounds(reference, width, height);
  const proj = projectedBounds(triangles, view);
  if (!ref.count || !Number.isFinite(proj.minU) || proj.maxU <= proj.minU || proj.maxV <= proj.minV) {
    return candidate;
  }
  const refW = ref.right - ref.left + 1;
  const refH = ref.bottom - ref.top + 1;
  const meshW = proj.maxU - proj.minU;
  const meshH = proj.maxV - proj.minV;
  const scale = Math.min(refW / meshW, refH / meshH);
  const meshCx = (proj.minU + proj.maxU) / 2;
  const meshCy = (proj.minV + proj.maxV) / 2;
  const refCx = (ref.left + ref.right) / 2;
  const refCy = (ref.top + ref.bottom) / 2;
  const toScreen = (u: number, v: number): [number, number] => [
    refCx + (u - meshCx) * scale,
    refCy - (v - meshCy) * scale
  ];
  for (const t of triangles) {
    const a = toScreen(...projectVertex(t, 0, view));
    const b = toScreen(...projectVertex(t, 3, view));
    const c = toScreen(...projectVertex(t, 6, view));
    fillTriangle(candidate, width, height, a[0], a[1], b[0], b[1], c[0], c[1]);
  }
  return candidate;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function scoreUncalibratedSilhouette(
  triangles: Triangle[],
  reference: Uint8Array,
  width: number,
  height: number,
  threshold: number
): SilhouetteDiagnostic {
  const views = AXIS_VIEWS.map(view => {
    const candidate = rasterizeAlignedSilhouette(triangles, view, reference, width, height);
    const metrics = silhouetteMetrics(reference, candidate);
    return { view, ...metrics };
  });
  const ious = views.map(v => v.iou).filter((n): n is number => n !== null);
  return {
    evaluator: SILHOUETTE_EVALUATOR,
    threshold,
    alignment: "uniform-bbox",
    photo_fidelity: "not_assessed",
    views,
    median_iou: median(ious),
    best_iou: ious.length ? Math.max(...ious) : null
  };
}

export async function loadDarkReferenceMask(image: Uint8Array, threshold = 32) {
  const decoded = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = decoded.info;
  if (channels !== 4) throw new Error("Expected an RGBA decode of the reference photo");
  return {
    width,
    height,
    mask: darkBackgroundMask(decoded.data, width, height, threshold)
  };
}

export async function scoreReconstructionGlb(
  bytes: Uint8Array,
  options: { referenceImage?: Uint8Array; silhouetteThreshold?: number } = {}
): Promise<ReconstructionScore> {
  const started = performance.now();
  const inspection = inspectGlbBuffer(bytes);
  const quality = evaluateQualityReward(inspection.geometry, inspection.ok);
  const acceptance = await assessGlb(bytes);
  let geometry: GeometryDetail | null = null;
  let silhouette: SilhouetteDiagnostic | null = null;
  try {
    const triangles = await decodeWorldTriangles(bytes);
    geometry = measureGeometry(triangles);
    if (options.referenceImage && geometry.finite && triangles.length) {
      const threshold = options.silhouetteThreshold ?? 32;
      const reference = await loadDarkReferenceMask(options.referenceImage, threshold);
      silhouette = scoreUncalibratedSilhouette(
        triangles, reference.mask, reference.width, reference.height, threshold
      );
    }
  } catch {
    geometry = geometry ?? null;
    silhouette = null;
  }
  return {
    sha256: createHash("sha256").update(bytes).digest("hex"),
    sizeBytes: bytes.byteLength,
    inspection,
    quality,
    acceptance,
    geometry,
    silhouette,
    scoring_seconds: Number(((performance.now() - started) / 1000).toFixed(3))
  };
}

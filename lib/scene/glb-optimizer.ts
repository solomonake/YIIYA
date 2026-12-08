/**
 * GLB post-processing pipeline.
 *
 * Inputs:  raw GLB from a provider (often 5–50MB).
 * Outputs: compressed GLB (Draco + meshopt + KTX2 textures) at ~70-90% smaller,
 *          plus 3 LOD variants and a USDZ for iOS AR Quick Look.
 *
 * Library: gltf-transform (Apache-2.0)  https://gltf-transform.dev/
 * Texture compression via KTX2 needs the KTX-Software toolchain (toktx) for
 * full quality; for serverless we ship the meshopt+draco path and skip KTX2
 * unless the env-detected toolchain is present.
 *
 * Designed to run inside services/reconstruction_worker (Node 20). If you
 * run it inside a Vercel function, the time budget is the function timeout —
 * for paid Vercel plans, increase memory + duration accordingly.
 */
import { NodeIO, getBounds, type Document, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
  center,
  dedup,
  draco,
  meshopt,
  normals,
  prune,
  resample,
  simplify,
  textureCompress,
  weld
} from "@gltf-transform/functions";
import sharp from "sharp";

import {
  bakeVertexColorsToTexture,
  extractTriangleSoup,
  measureShapeChange
} from "@/lib/scene/mesh-metrics";

export type OptimizationProfile = "max-quality" | "balanced" | "mobile";

export type ArProfile = "high" | "safe";

export const AR_PROFILE_LIMITS: Record<
  ArProfile,
  { maxTriangles: number; targetMaxBytes: number; maxTexturePx: number }
> = {
  // Real iPhone 16 testing confirmed 1.86M tris / 81 MB loads and runs fine in Quick Look.
  high: {
    maxTriangles: 2_000_000,
    targetMaxBytes: 80_000_000,
    maxTexturePx: 2048
  },
  // Conservative cross-device mobile AR budget (Google Scene Viewer / older phones).
  safe: {
    maxTriangles: 100_000,
    targetMaxBytes: 10_000_000,
    maxTexturePx: 2048
  }
};

export const DEFAULT_MAX_SHAPE_CHANGE_RATIO = 0.01; // 1% of bbox diagonal

export class ShapeChangeExceededError extends Error {
  readonly chamferRatio: number;
  readonly hausdorffRatio: number;
  readonly maxShapeChangeRatio: number;
  readonly trianglesBefore: number;
  readonly trianglesAfter: number;

  constructor(params: {
    chamferRatio: number;
    hausdorffRatio: number;
    maxShapeChangeRatio: number;
    trianglesBefore: number;
    trianglesAfter: number;
  }) {
    const chamferPct = (params.chamferRatio * 100).toFixed(2);
    const limitPct = (params.maxShapeChangeRatio * 100).toFixed(2);
    super(
      `Decimation refused: shape change ${chamferPct}% exceeds ${limitPct}% limit (triangles ${params.trianglesBefore} -> ${params.trianglesAfter}).`
    );
    this.name = "ShapeChangeExceededError";
    this.chamferRatio = params.chamferRatio;
    this.hausdorffRatio = params.hausdorffRatio;
    this.maxShapeChangeRatio = params.maxShapeChangeRatio;
    this.trianglesBefore = params.trianglesBefore;
    this.trianglesAfter = params.trianglesAfter;
  }
}

export type OptimizedBundle = {
  glb: Buffer;
  bytesBefore: number;
  bytesAfter: number;
  ratio: number;
};

export type ArNormalizeOptions = {
  /**
   * AR budget profile:
   *  - "high" (default): no decimation unless > 2M triangles or > 80 MB.
   *  - "safe": decimate to <= 100k triangles and <= 10 MB.
   */
  arProfile?: ArProfile;
  /** Optional triangle ceiling override (defaults to arProfile limit). */
  maxTriangles?: number;
  /** Longest texture pixel side (default 2048 for Scene Viewer & Quick Look). */
  maxTexturePx?: number;
  /** Optional physical longest-side scale target in metres. */
  targetMaxMeters?: number;
  /** Translate scene so min.y = 0 and X/Z are centred at 0 (default true). */
  groundToZero?: boolean;
  /**
   * Bake COLOR_0 vertex colors into a compact baseColorTexture PNG for
   * primitives without textures (fixes iOS Quick Look dropping COLOR_0).
   * Default false (preserves COLOR_0 directly through weld/simplify/export).
   */
  bakeVertexColors?: boolean;
  /**
   * Texture format strategy:
   *  - "auto": JPEG for opaque textures, PNG for alpha textures (no WebP).
   *  - "jpeg": JPEG for opaque textures, keep alpha textures as PNG.
   *  - "png": PNG for all textures.
   */
  textureFormat?: "auto" | "jpeg" | "png";
  /** Relative geometric error cap for mesh simplification (default 0.01). */
  simplifyError?: number;
  /** Maximum allowed symmetric Chamfer shape change / bbox diagonal (default 0.01 = 1%). */
  maxShapeChangeRatio?: number;
  /** Target max output bytes override (defaults to arProfile limit). */
  targetMaxBytes?: number;
  /** Geometry compression (default "none" for maximum Scene Viewer / Quick Look / trimesh compatibility). */
  compress?: "none" | "meshopt" | "draco";
};

export type ArNormalizedBundle = OptimizedBundle & {
  arProfile: ArProfile;
  decimated: boolean;
  trianglesBefore: number;
  trianglesAfter: number;
  maxDimensionBefore: number | null;
  maxDimensionAfter: number | null;
  originOffsetBefore: number | null;
  originOffsetAfter: number | null;
  grounded: boolean;
  scaledToMeters: number | null;
  textureLimitPx: number;
  webpRemoved: boolean;
  hasVertexColorsBefore: boolean;
  hasVertexColorsAfter: boolean;
  vertexColorsBaked: boolean;
  /** Symmetric Chamfer distance / bbox diagonal after decimation (null if not decimated). */
  shapeChangeChamferRatio: number | null;
  /** Symmetric Hausdorff distance / bbox diagonal after decimation (null if not decimated). */
  shapeChangeHausdorffRatio: number | null;
};

let _ioPlain: NodeIO | null = null;
let _ioFull: NodeIO | null = null;
let _meshoptEncoder: unknown = null;
let _meshoptSimplifier: unknown = null;

function glbUsesDraco(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 20) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLen = view.getUint32(12, true);
  const end = Math.min(bytes.byteLength, 20 + jsonLen);
  const jsonText = new TextDecoder().decode(bytes.subarray(20, end));
  return jsonText.includes("KHR_draco_mesh_compression");
}

async function io(options: { needDraco?: boolean; needEncoders?: boolean } = {}): Promise<NodeIO> {
  const needDraco = Boolean(options.needDraco || options.needEncoders);
  if (!needDraco && !options.needEncoders && _ioPlain) return _ioPlain;
  if (needDraco && options.needEncoders && _ioFull) return _ioFull;

  const instance = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const deps: Record<string, unknown> = {};

  if (needDraco) {
    try {
      const draco3d = (await import("draco3dgltf")).default;
      deps["draco3d.decoder"] = await draco3d.createDecoderModule();
      if (options.needEncoders) {
        deps["draco3d.encoder"] = await draco3d.createEncoderModule();
      }
    } catch {
      // Draco WASM optional for uncompressed GLBs.
    }
  }

  try {
    const meshoptMod = await import("meshoptimizer");
    await meshoptMod.MeshoptDecoder.ready;
    deps["meshopt.decoder"] = meshoptMod.MeshoptDecoder;
    if (options.needEncoders) {
      await meshoptMod.MeshoptEncoder.ready;
      deps["meshopt.encoder"] = meshoptMod.MeshoptEncoder;
      _meshoptEncoder = meshoptMod.MeshoptEncoder;
    }
  } catch {
    // Meshopt WASM optional when not decoding/encoding compressed GLBs.
  }

  if (Object.keys(deps).length > 0) {
    instance.registerDependencies(deps as Parameters<NodeIO["registerDependencies"]>[0]);
  }
  if (!needDraco && !options.needEncoders) _ioPlain = instance;
  if (needDraco && options.needEncoders) _ioFull = instance;
  return instance;
}

async function getMeshoptSimplifier(): Promise<unknown> {
  if (_meshoptSimplifier) return _meshoptSimplifier;
  const { MeshoptSimplifier } = await import("meshoptimizer");
  await MeshoptSimplifier.ready;
  _meshoptSimplifier = MeshoptSimplifier;
  return _meshoptSimplifier;
}

function countDocumentTriangles(doc: Document): number {
  const root = doc.getRoot();
  let total = 0;

  const countMesh = (mesh: ReturnType<Node["getMesh"]>) => {
    if (!mesh) return;
    for (const prim of mesh.listPrimitives()) {
      const mode = prim.getMode();
      if (mode !== 4 && mode !== undefined && mode !== null) continue;
      const indices = prim.getIndices();
      const pos = prim.getAttribute("POSITION");
      const count = indices ? indices.getCount() : pos ? pos.getCount() : 0;
      total += Math.floor(count / 3);
    }
  };

  const scenes = root.listScenes();
  if (scenes.length > 0) {
    const visit = (node: Node) => {
      countMesh(node.getMesh());
      for (const child of node.listChildren()) visit(child);
    };
    for (const scene of scenes) {
      for (const child of scene.listChildren()) visit(child);
    }
  } else {
    for (const mesh of root.listMeshes()) countMesh(mesh);
  }

  return total;
}

function measureBoundsMetrics(doc: Document): {
  maxDimension: number | null;
  originOffset: number | null;
} {
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  if (!scene) return { maxDimension: null, originOffset: null };
  const bbox = getBounds(scene);
  const dx = bbox.max[0] - bbox.min[0];
  const dy = bbox.max[1] - bbox.min[1];
  const dz = bbox.max[2] - bbox.min[2];
  const maxDim = Math.max(dx, dy, dz);
  return {
    maxDimension: Number.isFinite(maxDim) && maxDim > 0 ? maxDim : null,
    originOffset: Number.isFinite(dy) && dy > 0 ? bbox.min[1] / dy : null
  };
}

function documentHasVertexColors(doc: Document): boolean {
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getAttribute("COLOR_0")) return true;
    }
  }
  return false;
}

function totalTextureBytes(doc: Document): number {
  let sum = 0;
  for (const tex of doc.getRoot().listTextures()) {
    sum += tex.getImage()?.byteLength ?? 0;
  }
  return sum;
}

function applyUniformScale(doc: Document, factor: number): void {
  if (!Number.isFinite(factor) || factor <= 0 || Math.abs(factor - 1) < 1e-6) return;
  for (const scene of doc.getRoot().listScenes()) {
    const children = scene.listChildren();
    if (children.length === 0) continue;
    const wrapper = doc.createNode("YiiyaArScale").setScale([factor, factor, factor]);
    for (const child of children) {
      scene.removeChild(child);
      wrapper.addChild(child);
    }
    scene.addChild(wrapper);
  }
}

async function normalizeTexturesForAr(
  doc: Document,
  maxTexturePx: number,
  textureFormat: "auto" | "jpeg" | "png",
  jpegQuality: number
): Promise<void> {
  if (doc.getRoot().listTextures().length === 0) return;

  if (textureFormat === "png") {
    await doc.transform(
      textureCompress({
        encoder: sharp,
        targetFormat: "png",
        resize: [maxTexturePx, maxTexturePx]
      })
    );
  } else {
    // 1) Encode opaque textures (including WebP and oversized PNGs) to JPEG.
    await doc.transform(
      textureCompress({
        encoder: sharp,
        targetFormat: "jpeg",
        quality: jpegQuality,
        resize: [maxTexturePx, maxTexturePx]
      })
    );
    // 2) Re-encode remaining alpha textures (e.g. WebP with alpha or >maxPx PNG) to PNG.
    await doc.transform(
      textureCompress({
        encoder: sharp,
        targetFormat: "png",
        formats: /^image\/(webp|png)$/i,
        resize: [maxTexturePx, maxTexturePx]
      })
    );
  }
}

function stripUnusedWebpExtension(doc: Document): boolean {
  const stillUsesWebp = doc
    .getRoot()
    .listTextures()
    .some((tex) => tex.getMimeType().toLowerCase() === "image/webp");
  if (stillUsesWebp) return false;

  let removed = false;
  for (const ext of doc.getRoot().listExtensionsUsed()) {
    if (ext.extensionName === "EXT_texture_webp") {
      ext.dispose();
      removed = true;
    }
  }
  return removed;
}

/**
 * Deterministic AR-readiness compiler for raw provider GLBs.
 *
 * Profiles:
 *  - "high" (default): preserves full geometry up to 2M tris / 80 MB.
 *  - "safe": decimates to <= 100k tris and <= 10 MB for older phones / Scene Viewer.
 *
 * Always preserves COLOR_0 through weld/decimate/export, optionally bakes
 * COLOR_0 into a small baseColorTexture PNG for iOS Quick Look, keeps baked
 * min.y = 0 grounding for Android Scene Viewer and WebXR, and refuses any
 * decimation whose symmetric Chamfer shape change exceeds maxShapeChangeRatio (1%).
 */
export async function normalizeGlbForAr(
  input: Buffer | Uint8Array,
  options: ArNormalizeOptions = {}
): Promise<ArNormalizedBundle> {
  const arProfile: ArProfile = options.arProfile ?? "high";
  const limits = AR_PROFILE_LIMITS[arProfile];
  const maxTriangles = options.maxTriangles ?? limits.maxTriangles;
  let textureLimitPx = options.maxTexturePx ?? limits.maxTexturePx;
  const groundToZero = options.groundToZero ?? true;
  const bakeVertexColors = options.bakeVertexColors ?? false;
  const textureFormat = options.textureFormat ?? "auto";
  const simplifyError = options.simplifyError ?? 0.01;
  const maxShapeChangeRatio = options.maxShapeChangeRatio ?? DEFAULT_MAX_SHAPE_CHANGE_RATIO;
  const targetMaxBytes = options.targetMaxBytes ?? limits.targetMaxBytes;
  const compress = options.compress ?? "none";

  const bytesBefore = input.byteLength;
  const inputBytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const reader = await io({
    needDraco: compress === "draco" || glbUsesDraco(inputBytes),
    needEncoders: compress !== "none"
  });
  const doc = await reader.readBinary(inputBytes);

  const hadWebp =
    doc
      .getRoot()
      .listExtensionsUsed()
      .some((ext) => ext.extensionName === "EXT_texture_webp") ||
    doc
      .getRoot()
      .listTextures()
      .some((tex) => tex.getMimeType().toLowerCase() === "image/webp");

  const hasVertexColorsBefore = documentHasVertexColors(doc);
  const trianglesBefore = countDocumentTriangles(doc);
  const boundsBefore = measureBoundsMetrics(doc);
  const maxDimensionBefore = boundsBefore.maxDimension;
  const originOffsetBefore = boundsBefore.originOffset;

  // 1) Hygiene (dedup/prune/resample preserve COLOR_0).
  await doc.transform(dedup(), prune(), resample());

  // 2) Re-encode existing textures first so byte-size decisions reflect real post-texture size.
  const texBytesBefore = totalTextureBytes(doc);
  await normalizeTexturesForAr(doc, textureLimitPx, textureFormat, 85);
  const texBytesAfter = totalTextureBytes(doc);
  const webpRemoved = stripUnusedWebpExtension(doc) || hadWebp;
  const estimatedBytesAfterTex = Math.max(0, bytesBefore - (texBytesBefore - texBytesAfter));

  // 3) Profile-aware decimation with symmetric surface-to-triangle shape-change gate.
  let decimated = false;
  let shapeChangeChamferRatio: number | null = null;
  let shapeChangeHausdorffRatio: number | null = null;

  const exceedsTris = maxTriangles > 0 && trianglesBefore > maxTriangles;
  const exceedsBytes = targetMaxBytes > 0 && estimatedBytesAfterTex > targetMaxBytes;

  if (exceedsTris || exceedsBytes) {
    let targetTris = maxTriangles;
    if (!exceedsTris && exceedsBytes && estimatedBytesAfterTex > 0) {
      // Scale triangles down proportionally to bring file under targetMaxBytes.
      const byteRatio = (targetMaxBytes * 0.9) / estimatedBytesAfterTex;
      targetTris = Math.max(1000, Math.floor(trianglesBefore * byteRatio));
    }

    if (targetTris > 0 && trianglesBefore > targetTris) {
      const soupBefore = extractTriangleSoup(doc);
      const simplifier = await getMeshoptSimplifier();

      await doc.transform(weld());
      const targetRatio = Math.max(0.005, Math.min(1, (targetTris * 0.92) / trianglesBefore));
      await doc.transform(
        simplify({
          simplifier,
          ratio: targetRatio,
          error: simplifyError
        })
      );

      const midCount = countDocumentTriangles(doc);
      if (midCount > targetTris) {
        const retryRatio = Math.max(0.005, Math.min(1, (targetTris * 0.9) / midCount));
        await doc.transform(
          simplify({
            simplifier,
            ratio: retryRatio,
            error: Math.max(simplifyError * 5, 0.05)
          })
        );
      }
      await doc.transform(prune());

      const soupAfter = extractTriangleSoup(doc);
      const metrics = measureShapeChange(soupBefore, soupAfter);
      shapeChangeChamferRatio = metrics.chamferRatio;
      shapeChangeHausdorffRatio = metrics.hausdorffRatio;
      decimated = true;

      const trisAfterDecimate = countDocumentTriangles(doc);
      if (shapeChangeChamferRatio > maxShapeChangeRatio) {
        throw new ShapeChangeExceededError({
          chamferRatio: shapeChangeChamferRatio,
          hausdorffRatio: shapeChangeHausdorffRatio,
          maxShapeChangeRatio,
          trianglesBefore,
          trianglesAfter: trisAfterDecimate
        });
      }
    }
  }

  // 4) Optional vertex-color baking into a compact PNG baseColorTexture for iOS Quick Look.
  let vertexColorsBaked = false;
  if (bakeVertexColors && documentHasVertexColors(doc)) {
    const baked = await bakeVertexColorsToTexture(doc);
    vertexColorsBaked = baked.bakedPrimitives > 0;
    if (vertexColorsBaked) {
      await doc.transform(prune());
    }
  }

  // Ensure every triangle primitive has valid unit normals (Three.js USDZExporter
  // writes (0,0,0) for missing normals, which breaks iOS Quick Look shading).
  const missingNormals = doc
    .getRoot()
    .listMeshes()
    .some((m) =>
      m
        .listPrimitives()
        .some((p) => (p.getMode() === 4 || p.getMode() == null) && !p.getAttribute("NORMAL"))
    );
  if (missingNormals) {
    await doc.transform(normals({ overwrite: false }));
  }

  // 5) Optional physical scaling + baked min.y = 0 grounding (needed for Scene Viewer & WebXR).
  let scaledToMeters: number | null = null;
  if (
    typeof options.targetMaxMeters === "number" &&
    Number.isFinite(options.targetMaxMeters) &&
    options.targetMaxMeters > 0 &&
    maxDimensionBefore !== null &&
    maxDimensionBefore > 0
  ) {
    applyUniformScale(doc, options.targetMaxMeters / maxDimensionBefore);
    scaledToMeters = options.targetMaxMeters;
  }

  if (groundToZero) {
    await doc.transform(center({ pivot: "below" }));
  }

  // 6) Optional geometry compression.
  if (compress === "draco") {
    await doc.transform(draco({ method: "edgebreaker", encodeSpeed: 5, decodeSpeed: 5 }));
  } else if (compress === "meshopt" && _meshoptEncoder) {
    await doc.transform(meshopt({ encoder: _meshoptEncoder, level: "medium" }));
  }

  let out = Buffer.from(await reader.writeBinary(doc));

  // 7) File-size safety pass: step down non-atlas textures to 1024px if still above targetMaxBytes.
  if (
    out.byteLength > targetMaxBytes &&
    textureLimitPx > 1024 &&
    !vertexColorsBaked &&
    doc.getRoot().listTextures().length > 0
  ) {
    textureLimitPx = 1024;
    await normalizeTexturesForAr(doc, textureLimitPx, textureFormat, 80);
    stripUnusedWebpExtension(doc);
    out = Buffer.from(await reader.writeBinary(doc));
  }

  const trianglesAfter = countDocumentTriangles(doc);
  const boundsAfter = measureBoundsMetrics(doc);
  const hasVertexColorsAfter = documentHasVertexColors(doc);

  return {
    glb: out,
    arProfile,
    decimated,
    bytesBefore,
    bytesAfter: out.byteLength,
    ratio: bytesBefore > 0 ? out.byteLength / bytesBefore : 1,
    trianglesBefore,
    trianglesAfter,
    maxDimensionBefore,
    maxDimensionAfter: boundsAfter.maxDimension,
    originOffsetBefore,
    originOffsetAfter: boundsAfter.originOffset,
    grounded: groundToZero,
    scaledToMeters,
    textureLimitPx,
    webpRemoved: hadWebp && webpRemoved,
    hasVertexColorsBefore,
    hasVertexColorsAfter,
    vertexColorsBaked,
    shapeChangeChamferRatio,
    shapeChangeHausdorffRatio
  };
}

export async function optimizeGlb(
  input: Buffer,
  profile: OptimizationProfile = "balanced"
): Promise<OptimizedBundle> {
  const sizeBefore = input.byteLength;
  const reader = await io({ needEncoders: true });
  const doc = await reader.readBinary(input);

  // 1) Geometry hygiene
  await doc.transform(dedup(), prune(), resample());

  // 2) Texture compression — re-encode big PNGs to WebP for size.
  await doc.transform(
    textureCompress({
      encoder: sharp,
      targetFormat: profile === "mobile" ? "webp" : "webp",
      resize: profile === "mobile" ? [1024, 1024] : profile === "balanced" ? [2048, 2048] : [4096, 4096],
      slots: /(baseColor|emissive|metallicRoughness|normal|occlusion|opacity)Texture/
    })
  );

  // 3) Geometry compression — Draco for triangle meshes.
  await doc.transform(
    draco({
      method: "edgebreaker",
      encodeSpeed: profile === "mobile" ? 0 : 5,
      decodeSpeed: 5
    })
  );

  // 4) Meshopt for vertex/index quantization (stacks with Draco).
  if (_meshoptEncoder) {
    await doc.transform(
      meshopt({ encoder: _meshoptEncoder, level: profile === "max-quality" ? "medium" : "high" })
    );
  }

  const out = Buffer.from(await reader.writeBinary(doc));
  return {
    glb: out,
    bytesBefore: sizeBefore,
    bytesAfter: out.byteLength,
    ratio: out.byteLength / sizeBefore
  };
}

/**
 * Generate three LOD versions for adaptive client-side loading.
 * The renderer picks the right LOD based on device pixel ratio and FPS.
 */
export async function generateLods(input: Buffer): Promise<{ high: Buffer; mid: Buffer; low: Buffer }> {
  const [high, mid, low] = await Promise.all([
    optimizeGlb(input, "max-quality"),
    optimizeGlb(input, "balanced"),
    optimizeGlb(input, "mobile")
  ]);
  return { high: high.glb, mid: mid.glb, low: low.glb };
}

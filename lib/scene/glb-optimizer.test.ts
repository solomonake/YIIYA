import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { inspectGlbBuffer } from "@/lib/scene/glb-inspect";
import {
  normalizeGlbForAr,
  ShapeChangeExceededError
} from "@/lib/scene/glb-optimizer";
import { evaluateReadiness } from "@/lib/scene/readiness";

/**
 * Build a synthetic raw GLB matching common 3D-generator failure modes:
 *  - Centred below y=0 (min.y = -1, max.y = +1)
 *  - Configurable triangle count (grid of `gridN x gridN x 2` triangles)
 *  - Optional WebP texture or COLOR_0 vertex colors (no textures)
 */
async function buildSyntheticGlb(options: {
  gridN: number;
  texPx?: number;
  vertexColors?: boolean;
  bumpy?: boolean;
  omitNormals?: boolean;
}): Promise<Buffer> {
  const { gridN, texPx, vertexColors = false, bumpy = false, omitNormals = false } = options;
  const doc = new Document();
  const buf = doc.createBuffer();

  const vertCount = (gridN + 1) * (gridN + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = vertexColors ? new Uint8Array(vertCount * 4) : null;

  let vi = 0;
  for (let iy = 0; iy <= gridN; iy += 1) {
    for (let ix = 0; ix <= gridN; ix += 1) {
      const u = ix / gridN;
      const v = iy / gridN;
      const x = (u - 0.5) * 2.0 + 0.35; // intentionally off-centre X
      const y = (v - 0.5) * 2.0; // min.y = -1.0, max.y = +1.0 (sunk)
      const z = bumpy
        ? Math.sin(u * Math.PI * 6) * Math.cos(v * Math.PI * 6) * 0.45
        : Math.sin(u * Math.PI) * 0.25;
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;
      normals[vi * 3] = 0;
      normals[vi * 3 + 1] = 0;
      normals[vi * 3 + 2] = 1;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = v;
      if (colors) {
        colors[vi * 4] = Math.round(120 + u * 110);
        colors[vi * 4 + 1] = Math.round(90 + v * 100);
        colors[vi * 4 + 2] = 45;
        colors[vi * 4 + 3] = 255;
      }
      vi += 1;
    }
  }

  const indices = new Uint32Array(gridN * gridN * 6);
  let ii = 0;
  for (let iy = 0; iy < gridN; iy += 1) {
    for (let ix = 0; ix < gridN; ix += 1) {
      const a = iy * (gridN + 1) + ix;
      const b = a + 1;
      const c = a + (gridN + 1);
      const d = c + 1;
      indices[ii++] = a;
      indices[ii++] = b;
      indices[ii++] = c;
      indices[ii++] = b;
      indices[ii++] = d;
      indices[ii++] = c;
    }
  }

  const material = doc
    .createMaterial("mat")
    .setRoughnessFactor(1)
    .setMetallicFactor(1);

  if (texPx) {
    const webpBytes = await sharp({
      create: { width: texPx, height: texPx, channels: 3, background: { r: 190, g: 120, b: 60 } }
    })
      .webp({ quality: 80 })
      .toBuffer();

    doc.createExtension(EXTTextureWebP).setRequired(false);
    const texture = doc
      .createTexture("albedo")
      .setMimeType("image/webp")
      .setImage(new Uint8Array(webpBytes));
    material.setBaseColorTexture(texture).setRoughnessFactor(0.6).setMetallicFactor(0.1);
  }

  const prim = doc
    .createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(positions).setBuffer(buf))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(indices).setBuffer(buf))
    .setMaterial(material);

  if (!omitNormals) {
    prim.setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(normals).setBuffer(buf));
  }

  if (texPx) {
    prim.setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(uvs).setBuffer(buf));
  }
  if (colors) {
    prim.setAttribute(
      "COLOR_0",
      doc
        .createAccessor()
        .setType("VEC4")
        .setNormalized(true)
        .setArray(colors)
        .setBuffer(buf)
    );
  }

  const mesh = doc.createMesh("raw").addPrimitive(prim);
  const node = doc.createNode("root").setMesh(mesh);
  doc.createScene("scene").addChild(node);

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  return Buffer.from(await io.writeBinary(doc));
}

describe("normalizeGlbForAr", () => {
  it("defaults to arProfile='high' without decimating meshes under 2M tris / 80 MB, while grounding and stripping WebP", async () => {
    const raw = await buildSyntheticGlb({ gridN: 40, texPx: 256 }); // 3,200 triangles, 256px WebP, minY = -1.0
    const result = await normalizeGlbForAr(raw, {
      maxTexturePx: 128,
      targetMaxMeters: 0.5
    });

    expect(result.arProfile).toBe("high");
    expect(result.decimated).toBe(false);
    expect(result.trianglesBefore).toBe(3200);
    expect(result.trianglesAfter).toBe(3200);
    expect(result.shapeChangeChamferRatio).toBeNull();
    expect(result.grounded).toBe(true);
    expect(result.webpRemoved).toBe(true);

    const after = inspectGlbBuffer(new Uint8Array(result.glb), result.glb.byteLength);
    expect(after.ok).toBe(true);
    expect(after.geometry?.restsOnGround).toBe(true);
    expect(Math.abs(after.geometry?.originGroundOffsetRatio ?? 1)).toBeLessThan(0.02);
    expect(after.geometry?.bounds?.maxDimension).toBeCloseTo(0.5, 2);
    expect(after.geometry?.usesWebpTextures).toBe(false);
    expect(after.geometry?.maxTexturePx).toBeLessThanOrEqual(128);
  });

  it("decimates under arProfile='safe', reports shape change <= 1%, and passes AR readiness", async () => {
    const raw = await buildSyntheticGlb({ gridN: 40, texPx: 256 }); // 3,200 triangles
    const result = await normalizeGlbForAr(raw, {
      arProfile: "safe",
      maxTriangles: 1000,
      maxTexturePx: 128,
      targetMaxMeters: 0.5
    });

    expect(result.arProfile).toBe("safe");
    expect(result.decimated).toBe(true);
    expect(result.trianglesAfter).toBeLessThanOrEqual(1000);
    expect(result.shapeChangeChamferRatio).not.toBeNull();
    expect(result.shapeChangeChamferRatio!).toBeLessThanOrEqual(0.01);

    const after = inspectGlbBuffer(new Uint8Array(result.glb), result.glb.byteLength);
    expect(after.ok).toBe(true);
    const readiness = evaluateReadiness(after.geometry!, {
      destination: "ar",
      qualityTargets: {
        topology: "preview",
        texture: "pbr",
        manufacturable: false,
        riggable: false,
        cadFriendly: false
      },
      dimensions: { unit: "cm", height: 50 }
    });

    const statusOf = (label: string) =>
      readiness.checks.find((c) => c.label === label)?.status;

    expect(statusOf("Triangle budget")).toBe("ready");
    expect(statusOf("Ground placement")).toBe("ready");
    expect(statusOf("Pivot and origin")).toBe("ready");
    expect(statusOf("AR file size")).toBe("ready");
    expect(statusOf("AR texture budget")).toBe("ready");
    expect(readiness.label).toBe("handoff");
  });

  it("preserves COLOR_0 vertex colors through weld, decimation, and export", async () => {
    const raw = await buildSyntheticGlb({ gridN: 30, vertexColors: true }); // 1,800 triangles, COLOR_0 only
    const result = await normalizeGlbForAr(raw, {
      arProfile: "safe",
      maxTriangles: 900,
      bakeVertexColors: false
    });

    expect(result.decimated).toBe(true);
    expect(result.hasVertexColorsBefore).toBe(true);
    expect(result.hasVertexColorsAfter).toBe(true);
    expect(result.vertexColorsBaked).toBe(false);

    const after = inspectGlbBuffer(new Uint8Array(result.glb), result.glb.byteLength);
    expect(after.ok).toBe(true);
    expect(after.geometry?.hasVertexColors).toBe(true);
    expect(after.geometry?.restsOnGround).toBe(true);
  });

  it("bakes COLOR_0 vertex colors into a compact PNG texture and generates missing normals for Quick Look USDZ", async () => {
    const raw = await buildSyntheticGlb({ gridN: 20, vertexColors: true, omitNormals: true }); // 800 tris, COLOR_0 only, no NORMAL
    const before = inspectGlbBuffer(new Uint8Array(raw), raw.byteLength);
    expect(before.geometry?.hasNormals).toBe(false);

    const result = await normalizeGlbForAr(raw, {
      arProfile: "high",
      bakeVertexColors: true
    });

    expect(result.hasVertexColorsBefore).toBe(true);
    expect(result.hasVertexColorsAfter).toBe(false);
    expect(result.vertexColorsBaked).toBe(true);

    const after = inspectGlbBuffer(new Uint8Array(result.glb), result.glb.byteLength);
    expect(after.ok).toBe(true);
    expect(after.geometry?.hasUvs).toBe(true);
    expect(after.geometry?.hasNormals).toBe(true);
    expect(after.geometry?.textures).toBe(1);
    expect(after.geometry?.hasVertexColors).toBe(false);
    expect(after.geometry?.maxTexturePx).toBeLessThanOrEqual(512);
    expect(after.geometry?.restsOnGround).toBe(true);

    const readiness = evaluateReadiness(after.geometry!, {
      destination: "ar",
      qualityTargets: {
        topology: "preview",
        texture: "pbr",
        manufacturable: false,
        riggable: false,
        cadFriendly: false
      },
      dimensions: undefined
    });
    expect(readiness.checks.some((c) => c.label === "AR vertex colors")).toBe(false);
  });

  it("refuses decimation when symmetric shape change exceeds 1% of bbox diagonal", async () => {
    // High-frequency bumpy surface aggressively collapsed to ~20 triangles distorts > 1%.
    const raw = await buildSyntheticGlb({ gridN: 32, bumpy: true }); // 2,048 triangles
    await expect(
      normalizeGlbForAr(raw, {
        arProfile: "safe",
        maxTriangles: 20,
        simplifyError: 1.0,
        maxShapeChangeRatio: 0.01
      })
    ).rejects.toThrow(ShapeChangeExceededError);
  });
});

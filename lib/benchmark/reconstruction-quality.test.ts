import { Document, NodeIO } from "@gltf-transform/core";
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  darkBackgroundMask,
  decodeWorldTriangles,
  measureGeometry,
  rasterizeAlignedSilhouette,
  scoreReconstructionGlb,
  scoreUncalibratedSilhouette
} from "./reconstruction-quality";

async function quadGlb(scale = 1): Promise<Uint8Array> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const s = scale;
  const positions = new Float32Array([
    -s, -s, 0, s, -s, 0, s, s, 0,
    -s, -s, 0, s, s, 0, -s, s, 0
  ]);
  const normals = new Float32Array([
    0, 0, 1, 0, 0, 1, 0, 0, 1,
    0, 0, 1, 0, 0, 1, 0, 0, 1
  ]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]);
  const prim = doc.createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(positions).setBuffer(buffer))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(normals).setBuffer(buffer))
    .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(uvs).setBuffer(buffer))
    .setMaterial(doc.createMaterial().setBaseColorFactor([0.8, 0.2, 0.1, 1]));
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  return new NodeIO().writeBinary(doc);
}

async function inspectableQuad(): Promise<Uint8Array> {
  // inspectGlbBuffer rejects files under 2048 bytes as placeholders.
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rows = 12, cols = 12;
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= cols; x++) {
      positions.push((x / cols) * 2 - 1, (y / rows) * 2 - 1, 0);
      normals.push(0, 0, 1);
      uvs.push(x / cols, y / rows);
    }
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const a = y * (cols + 1) + x, b = a + 1, c = a + cols + 1, d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  const prim = doc.createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(positions)).setBuffer(buffer))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(new Float32Array(normals)).setBuffer(buffer))
    .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(new Float32Array(uvs)).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint16Array(indices)).setBuffer(buffer))
    .setMaterial(doc.createMaterial().setBaseColorFactor([0.8, 0.2, 0.1, 1]));
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  const bytes = await new NodeIO().writeBinary(doc);
  if (bytes.byteLength < 2048) throw new Error("Fixture GLB is still below the inspector size floor");
  return bytes;
}

async function squarePhoto(): Promise<Uint8Array> {
  const width = 64, height = 64;
  const pixels = Buffer.alloc(width * height * 3, 0);
  for (let y = 16; y < 48; y++) {
    for (let x = 16; x < 48; x++) {
      const o = (y * width + x) * 3;
      pixels[o] = 200; pixels[o + 1] = 180; pixels[o + 2] = 40;
    }
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

describe("reconstruction quality metrics", () => {
  it("builds a dark-background mask from real pixel thresholds", () => {
    const rgba = Uint8Array.of(
      0, 0, 0, 255,
      40, 10, 10, 255,
      8, 8, 8, 255,
      255, 255, 255, 255
    );
    expect(Array.from(darkBackgroundMask(rgba, 2, 2, 32))).toEqual([0, 1, 0, 1]);
  });

  it("counts a collapsed triangle as degenerate", () => {
    const good = Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0);
    const flat = Float32Array.of(0, 0, 0, 1, 0, 0, 2, 0, 0);
    expect(measureGeometry([good, flat])).toEqual({
      decoded_triangles: 2, degenerate_triangles: 1, finite: true
    });
  });

  it("aligns a decoded quad silhouette to a matching square photo", async () => {
    const bytes = await quadGlb();
    const triangles = await decodeWorldTriangles(bytes);
    expect(triangles).toHaveLength(2);
    const photo = await squarePhoto();
    const decoded = await sharp(photo).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const mask = darkBackgroundMask(decoded.data, decoded.info.width, decoded.info.height, 32);
    const raster = rasterizeAlignedSilhouette(triangles, "+z", mask, decoded.info.width, decoded.info.height);
    const diagnostic = scoreUncalibratedSilhouette(triangles, mask, decoded.info.width, decoded.info.height, 32);
    const front = diagnostic.views.find(view => view.view === "+z");
    expect(raster.some(Boolean)).toBe(true);
    expect(front?.eligible).toBe(true);
    expect(front?.iou).toBeGreaterThan(0.9);
    expect(diagnostic.photo_fidelity).toBe("not_assessed");
  });

  it("scores a real GLB with existing metadata, acceptance, and silhouette metrics", async () => {
    const bytes = await inspectableQuad();
    const photo = await squarePhoto();
    const score = await scoreReconstructionGlb(bytes, { referenceImage: photo });
    expect(score.sha256).toHaveLength(64);
    expect(score.quality.unknown).toContain("photo_fidelity");
    expect(score.acceptance.fidelity).toBe("not_assessed");
    expect(score.geometry?.decoded_triangles).toBe(288);
    expect(score.silhouette?.median_iou).toBeGreaterThan(0.5);
    expect(score.scoring_seconds).toBeGreaterThanOrEqual(0);
  });

  it("does not invent a silhouette score when the reference photo is omitted", async () => {
    const score = await scoreReconstructionGlb(await inspectableQuad());
    expect(score.silhouette).toBeNull();
    expect(score.quality.reward).toBeGreaterThanOrEqual(0);
  });
});

import { Document, NodeIO } from "@gltf-transform/core";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { glbToStl } from "./mesh-export";
import { measureStanding, soupFromStl } from "./stability";

const FACES = [0,2,1, 1,2,3, 4,5,6, 5,7,6, 0,1,4, 1,5,4, 2,6,3, 3,6,7, 0,4,2, 2,4,6, 1,3,5, 3,7,5];

/** A 0.1 x 0.4 x 0.1 m block. Skinned files store it shrunk, and only the skin restores it. */
async function block(skinned: boolean): Promise<Uint8Array> {
  const doc = new Document(), buffer = doc.createBuffer();
  const points = Array.from({ length: 8 }, (_, i) => [i & 1 ? .05 : -.05, i & 2 ? .4 : 0, i & 4 ? .05 : -.05]).flat();
  const stored = skinned ? points.map((v, i) => v / [0.05, 0.4, 0.05][i % 3]) : points;
  const prim = doc.createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(stored)).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint16Array(FACES)).setBuffer(buffer));
  const node = doc.createNode("block").setMesh(doc.createMesh().addPrimitive(prim));
  const scene = doc.createScene().addChild(node);
  if (skinned) {
    prim.setAttribute("JOINTS_0", doc.createAccessor().setType("VEC4").setArray(new Uint8Array(32)).setBuffer(buffer));
    prim.setAttribute("WEIGHTS_0", doc.createAccessor().setType("VEC4").setArray(new Float32Array(32).map((_, i) => i % 4 ? 0 : 1)).setBuffer(buffer));
    const joint = doc.createNode("root").setTranslation([0, .1, 0]);
    scene.addChild(joint);
    node.setSkin(doc.createSkin().addJoint(joint).setInverseBindMatrices(doc.createAccessor().setType("MAT4")
      .setArray(new Float32Array([.05,0,0,0, 0,.4,0,0, 0,0,.05,0, 0,-.1,0,1])).setBuffer(buffer)));
  }
  return new NodeIO().writeBinary(doc);
}

const extent = (stl: Buffer) => {
  const t = soupFromStl(stl), low = [9e9, 9e9, 9e9], high = [-9e9, -9e9, -9e9];
  // soupFromStl turns the file back to Y up, so read the raw file here.
  for (let i = 0; i < t.length / 9; i++) for (let k = 0; k < 9; k++) {
    const v = stl.readFloatLE(84 + i * 50 + 12 + k * 4); low[k % 3] = Math.min(low[k % 3], v); high[k % 3] = Math.max(high[k % 3], v);
  }
  return { size: high.map((v, k) => Math.round((v - low[k]) * 100) / 100), floor: Math.round(low[2] * 100) / 100 };
};

describe("print export", () => {
  it.each([["plain", false], ["skinned", true]])("writes a %s model in millimetres, standing up, on the bed", async (_name, skinned) => {
    expect(extent((await glbToStl(await block(skinned))).stl)).toEqual({ size: [100, 100, 400], floor: 0 });
  });
  it("scales to a chosen height", async () => {
    expect(extent((await glbToStl(await block(true), { heightMm: 80 })).stl)).toEqual({ size: [20, 20, 80], floor: 0 });
  });
  it("keeps faces outward, so the standing check agrees with the textbook", async () => {
    const standing = measureStanding(soupFromStl((await glbToStl(await block(true))).stl));
    expect(standing).toMatchObject({ status: "measured", verdict: "steady" });
    if (standing.status === "measured") expect(Math.abs(standing.tipsAtDegrees - 14.04)).toBeLessThanOrEqual(1);
  });
  it.each(["tobi", "sprout", "nova", "dino"])("exports the real %s at its true proportions", async name => {
    const file = `public/models/cast/${name}.glb`;
    if (!existsSync(file)) return;
    const { size } = extent((await glbToStl(new Uint8Array(readFileSync(file)), { heightMm: 100 })).stl);
    const printed: Record<string, number[]> = { tobi: [91.2, 75.1, 99.7], sprout: [83, 47.3, 99.7], nova: [84.3, 48.2, 99.7], dino: [59.6, 172, 99.7] };
    size.forEach((v, k) => expect(Math.abs(v - printed[name][k])).toBeLessThan(6));
  });
});

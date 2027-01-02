import { describe, expect, it } from "vitest";
import { measureStanding, type TriangleSoup } from "./stability";

function box(w: number, h: number, d: number, shiftX = 0, lean = 0): TriangleSoup {
  const corner = (i: number) => {
    const y = (i & 2 ? h : 0);
    return [(i & 1 ? w / 2 : -w / 2) + shiftX + lean * y, y, i & 4 ? d / 2 : -d / 2];
  };
  const faces = [0,2,1, 1,2,3, 4,5,6, 5,7,6, 0,1,4, 1,5,4, 2,6,3, 3,6,7, 0,4,2, 2,4,6, 1,3,5, 3,7,5];
  return new Float64Array(faces.flatMap(corner));
}

describe("will it stand", () => {
  it.each([["cube", 10, 45], ["tall block", 40, 14.04]])("matches the textbook angle for a %s", (_name, height, angle) => {
    const result = measureStanding(box(10, height, 10));
    expect(result.status).toBe("measured");
    if (result.status === "measured") expect(Math.abs(result.tipsAtDegrees - angle)).toBeLessThanOrEqual(1);
  });

  it("gives the same answer at any size or position", () => {
    const small = measureStanding(box(1, 4, 1)), large = measureStanding(box(100, 400, 100, 5_000));
    expect(small).toEqual(large);
  });

  it("calls a leaning tower unstable when its weight is outside its base", () => {
    expect(measureStanding(box(10, 40, 10, 0, 0.5))).toMatchObject({ status: "measured", verdict: "falls", tipsAtDegrees: 0 });
  });

  it.each([[10, "steady"], [60, "easily knocked over"]])("explains a %s high block in plain words", (height, verdict) => {
    expect(measureStanding(box(10, height as number, 10))).toMatchObject({ verdict });
  });

  it("does not guess when the surface is open", () => {
    expect(measureStanding(box(10, 10, 10).slice(0, 9 * 10))).toEqual({ status: "not_measured", reason: "open surface" });
    expect(measureStanding(new Float64Array())).toEqual({ status: "not_measured", reason: "open surface" });
  });
});

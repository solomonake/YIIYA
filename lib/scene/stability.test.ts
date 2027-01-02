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

  const join = (...parts: TriangleSoup[]) => new Float64Array(parts.flatMap(part => Array.from(part)));
  const moved = (t: TriangleSoup, y: number, scale = 1) => t.map((v, i) => v * scale + (i % 3 === 1 ? y : 0));

  it("measures a closed body with an open part hidden inside it", () => {
    const openPart = moved(box(4, 4, 4), 15).slice(0, 9 * 10);
    const result = measureStanding(join(box(10, 40, 10), openPart));
    expect(result).toMatchObject({ status: "measured", method: "estimated", verdict: "steady" });
    if (result.status === "measured") expect(Math.abs(result.tipsAtDegrees - 14.04)).toBeLessThanOrEqual(1.5);
  });

  it("does not count overlapping parts twice", () => {
    // A second copy of the top half, inside the block, must not make it look top heavy.
    const result = measureStanding(join(box(10, 40, 10), ...[0, 1, 2].map(() => moved(box(9, 19, 9), 20.5))));
    if (result.status !== "measured") throw new Error("expected a result");
    expect(Math.abs(result.tipsAtDegrees - 14.04)).toBeLessThanOrEqual(1.5);
  });

  it("still refuses when the body itself is open, even with a closed part inside", () => {
    const openBody = box(10, 40, 10).slice(0, 9 * 10);
    expect(measureStanding(openBody)).toEqual({ status: "not_measured", reason: "open surface" });
    expect(measureStanding(join(openBody, moved(box(3, 3, 3), 15)))).toEqual({ status: "not_measured", reason: "open surface" });
  });

  it("does not call a small rock onto a wider part a fall", () => {
    // A narrow foot under a wide tower. On the foot alone it passes its balance at 2 degrees,
    // lands on the tower's own edge at 4, and only really falls near 18.
    const foot = box(2, 0.6, 2), body = moved(box(20, 60, 20), 0.59);
    const result = measureStanding(join(foot, body));
    expect(result).toMatchObject({ status: "measured", verdict: "steady" });
    if (result.status === "measured") expect(Math.abs(result.tipsAtDegrees - 18)).toBeLessThanOrEqual(1.5);
  });
});

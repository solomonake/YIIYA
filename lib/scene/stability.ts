/** Nine numbers per triangle (three corners), Y up, outward faces, any unit. */
export type TriangleSoup = Float64Array;
export type Standing =
  | { status: "measured"; tipsAtDegrees: number; verdict: "steady" | "easily knocked over" | "falls"; balanceHeight: number }
  | { status: "not_measured"; reason: "open surface" };

const DIRECTIONS = 48;
const MAX_TILT = 60;
/** Below this, a nudge or an uneven shelf is enough. Our choice, not a published standard. */
export const STEADY_DEGREES = 10;

/** Is every edge used once in each direction? Volume and balance mean nothing otherwise. */
function isClosed(t: TriangleSoup, tolerance: number): boolean {
  const ids = new Map<string, number>();
  const id = (o: number) => {
    const key = `${Math.round(t[o] / tolerance)},${Math.round(t[o + 1] / tolerance)},${Math.round(t[o + 2] / tolerance)}`;
    let value = ids.get(key);
    if (value === undefined) ids.set(key, value = ids.size);
    return value;
  };
  const open = new Map<number, number>();
  const use = (a: number, b: number) => {
    if (a === b) return;
    const key = a < b ? a * 2 ** 26 + b : b * 2 ** 26 + a;
    const left = (open.get(key) ?? 0) + (a < b ? 1 : -1);
    if (left) open.set(key, left); else open.delete(key);
  };
  for (let o = 0; o < t.length; o += 9) {
    const a = id(o), b = id(o + 3), c = id(o + 6);
    use(a, b); use(b, c); use(c, a);
  }
  return open.size === 0;
}

/** How far a solid, evenly filled object can lean before it falls over.
 * Tipping lifts the balance point until it passes the top of a hill; after that gravity
 * finishes the job. Lean it in every direction and find the lowest hilltop.
 * Parts that overlap are counted twice, so treat a multi-part character as close, not exact. */
export function measureStanding(t: TriangleSoup): Standing {
  const openSurface: Standing = { status: "not_measured", reason: "open surface" };
  if (!t.length || t.length % 9) return openSurface;
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < t.length; i++) { const k = i % 3; if (t[i] < low[k]) low[k] = t[i]; if (t[i] > high[k]) high[k] = t[i]; }
  const size = Math.max(high[0] - low[0], high[1] - low[1], high[2] - low[2]);
  if (!(size > 0) || !Number.isFinite(size) || !isClosed(t, size * 1e-6)) return openSurface;

  let volume = 0; const center = [0, 0, 0];
  const at = (i: number) => (t[i] - low[i % 3]) / size;
  for (let o = 0; o < t.length; o += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [at(o), at(o + 1), at(o + 2), at(o + 3), at(o + 4), at(o + 5), at(o + 6), at(o + 7), at(o + 8)];
    const v = (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    volume += v; center[0] += v * (ax + bx + cx) / 4; center[1] += v * (ay + by + cy) / 4; center[2] += v * (az + bz + cz) / 4;
  }
  if (Math.abs(volume) < 1e-9) return openSurface;
  const com = center.map(c => c / volume);

  // Only points that touch the ground at some lean matter, so keep the lowest per direction.
  const points: number[] = [];
  for (let o = 0; o < t.length; o += 3) {
    const y = at(o + 1);
    if (y <= com[1] + 0.05) points.push(at(o) - com[0], y - com[1], at(o + 2) - com[2]);
  }
  const heightAt = (tilt: number, f: number) => {
    const a = tilt * Math.PI / 180, nx = Math.sin(a) * Math.cos(f), ny = Math.cos(a), nz = Math.sin(a) * Math.sin(f);
    let best = -Infinity;
    for (let i = 0; i < points.length; i += 3) { const h = -(points[i] * nx + points[i + 1] * ny + points[i + 2] * nz); if (h > best) best = h; }
    return best;
  };
  let tips = MAX_TILT;
  for (let k = 0; k < DIRECTIONS; k++) {
    const f = 2 * Math.PI * k / DIRECTIONS;
    let previous = heightAt(0, f);
    for (let tilt = 0.5; tilt <= tips; tilt += 0.5) {
      const height = heightAt(tilt, f);
      if (height < previous - 1e-9) { tips = tilt - 0.5; break; }
      previous = height;
    }
  }
  return {
    status: "measured", tipsAtDegrees: tips, balanceHeight: Number((com[1] * size / (high[1] - low[1])).toFixed(2)),
    verdict: tips <= 0 ? "falls" : tips < STEADY_DEGREES ? "easily knocked over" : "steady"
  };
}

/** Reads a binary STL written by glbToStl (Z up) back into Y up triangles. */
export function soupFromStl(stl: Uint8Array): TriangleSoup {
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const count = view.getUint32(80, true);
  const t = new Float64Array(count * 9);
  for (let i = 0; i < count; i++) for (let corner = 0; corner < 3; corner++) {
    const from = 84 + i * 50 + 12 + corner * 12, to = i * 9 + corner * 3;
    t[to] = view.getFloat32(from, true);
    t[to + 1] = view.getFloat32(from + 8, true);
    t[to + 2] = -view.getFloat32(from + 4, true);
  }
  return t;
}

/** Nine numbers per triangle (three corners), Y up, outward faces, any unit. */
export type TriangleSoup = Float64Array;
export type Standing =
  | { status: "measured"; tipsAtDegrees: number; verdict: "steady" | "easily knocked over" | "falls"; balanceHeight: number; method: "exact" | "estimated" }
  | { status: "not_measured"; reason: "open surface" };

const DIRECTIONS = 72;
const MAX_TILT = 60;
/** Coming to rest leaning more than this counts as fallen. Less is only a rock on rounded feet. Our choice. */
const RESTING_LEAN = 10;
/** Below this, a nudge or an uneven shelf is enough. Our choice, not a published standard. */
export const STEADY_DEGREES = 10;

/** True for one closed surface: every edge used once in each direction, all in one piece. */
function isSingleSolid(t: TriangleSoup, tolerance: number): boolean {
  const ids = new Map<string, number>();
  const id = (o: number) => {
    const key = `${Math.round(t[o] / tolerance)},${Math.round(t[o + 1] / tolerance)},${Math.round(t[o + 2] / tolerance)}`;
    let value = ids.get(key);
    if (value === undefined) ids.set(key, value = ids.size);
    return value;
  };
  const open = new Map<number, number>();
  const parent: number[] = [];
  const root = (x: number) => { while (parent[x] !== x) x = parent[x] = parent[parent[x]]; return x; };
  const use = (a: number, b: number) => {
    if (a === b) return;
    const key = a < b ? a * 2 ** 26 + b : b * 2 ** 26 + a;
    const left = (open.get(key) ?? 0) + (a < b ? 1 : -1);
    if (left) open.set(key, left); else open.delete(key);
  };
  for (let o = 0; o < t.length; o += 9) {
    const a = id(o), b = id(o + 3), c = id(o + 6);
    use(a, b); use(b, c); use(c, a);
    while (parent.length < ids.size) parent.push(parent.length);
    parent[root(a)] = root(b); parent[root(b)] = root(c);
  }
  return open.size === 0 && parent.every((_, i) => root(i) === root(0));
}

const GRID = 96;
const PROBES = 300;

/** How many times the surface wraps around a point: about 1 inside, 0 outside, even with small holes. */
function winding(p: Float64Array, x: number, y: number, z: number): number {
  let sum = 0;
  for (let o = 0; o < p.length; o += 9) {
    const ax = p[o] - x, ay = p[o + 1] - y, az = p[o + 2] - z, bx = p[o + 3] - x, by = p[o + 4] - y, bz = p[o + 5] - z;
    const cx = p[o + 6] - x, cy = p[o + 7] - y, cz = p[o + 8] - z;
    const a = Math.sqrt(ax * ax + ay * ay + az * az), b = Math.sqrt(bx * bx + by * by + bz * bz), c = Math.sqrt(cx * cx + cy * cy + cz * cz);
    const det = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    sum += Math.atan2(det, a * b * c + (ax * bx + ay * by + az * bz) * c + (bx * cx + by * cy + bz * cz) * a + (cx * ax + cy * ay + cz * az) * b);
  }
  return sum / (2 * Math.PI);
}

/** Balance point of everything the outside air cannot reach. Hidden open parts do not matter and
 * overlaps count once. Returns null if air gets in where the surface says it should not. */
function balancePointByFilling(p: Float64Array, extent: number[]): number[] | null {
  const cell = 1 / GRID;
  const [nx, ny, nz] = extent.map(e => Math.ceil(e * GRID) + 3);
  const SKIN = 1, AIR = 2;
  const cells = new Uint8Array(nx * ny * nz);
  const index = (x: number, y: number, z: number) => x + nx * (y + ny * z);
  const place = (v: number) => Math.floor(v * GRID) + 1;
  for (let o = 0; o < p.length; o += 9) {
    const side = (a: number, b: number) => Math.hypot(p[o + a] - p[o + b], p[o + a + 1] - p[o + b + 1], p[o + a + 2] - p[o + b + 2]);
    const steps = Math.max(1, Math.ceil(Math.max(side(0, 3), side(3, 6), side(6, 0)) / cell * 3));
    for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps - i; j++) {
      const u = i / steps, v = j / steps, w = 1 - u - v;
      cells[index(place(p[o] * w + p[o + 3] * u + p[o + 6] * v), place(p[o + 1] * w + p[o + 4] * u + p[o + 7] * v), place(p[o + 2] * w + p[o + 5] * u + p[o + 8] * v))] = SKIN;
    }
  }
  const stack = [0]; cells[0] = AIR;
  while (stack.length) {
    const at = stack.pop()!, x = at % nx, y = Math.floor(at / nx) % ny, z = Math.floor(at / (nx * ny));
    const visit = (ok: boolean, to: number) => { if (ok && !cells[to]) { cells[to] = AIR; stack.push(to); } };
    visit(x > 0, at - 1); visit(x < nx - 1, at + 1); visit(y > 0, at - nx); visit(y < ny - 1, at + nx);
    visit(z > 0, at - nx * ny); visit(z < nz - 1, at + nx * ny);
  }
  const center = (at: number) => [(at % nx - .5) * cell, (Math.floor(at / nx) % ny - .5) * cell, (Math.floor(at / (nx * ny)) - .5) * cell];

  // Ask a second, unrelated method about spread-out points. Both must agree on what is inside.
  let inside = 0, leaked = 0;
  const stride = Math.max(1, Math.floor(cells.length / PROBES)) | 1;
  for (let at = 0; at < cells.length; at += stride) {
    if (cells[at] === SKIN) continue;
    const [x, y, z] = center(at);
    if (Math.abs(winding(p, x, y, z)) < 0.6) continue;
    inside++; if (cells[at] === AIR) leaked++;
  }
  if (inside < 5 || leaked / inside > 0.05) return null;

  let mass = 0; const sum = [0, 0, 0];
  for (let at = 0; at < cells.length; at++) {
    if (cells[at] === AIR) continue;
    const share = cells[at] === SKIN ? 0.5 : 1; // the surface cuts through these cells
    mass += share; center(at).forEach((v, k) => { sum[k] += v * share; });
  }
  return sum.map(v => v / mass);
}

/** How far a solid, evenly filled object can lean before it falls over.
 * Tipping lifts the balance point until it passes the top of a hill; after that gravity
 * finishes the job. Lean it in every direction and find the lowest hilltop.
 * One closed solid is worked out exactly. Anything else is filled on a grid and marked as estimated. */
export function measureStanding(t: TriangleSoup): Standing {
  const openSurface: Standing = { status: "not_measured", reason: "open surface" };
  if (!t.length || t.length % 9) return openSurface;
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < t.length; i++) { const k = i % 3; if (t[i] < low[k]) low[k] = t[i]; if (t[i] > high[k]) high[k] = t[i]; }
  const size = Math.max(high[0] - low[0], high[1] - low[1], high[2] - low[2]);
  if (!(size > 0) || !Number.isFinite(size)) return openSurface;
  const at = (i: number) => (t[i] - low[i % 3]) / size;

  const exact = isSingleSolid(t, size * 1e-6);
  let com: number[] | null;
  if (exact) {
    let volume = 0; const center = [0, 0, 0];
    for (let o = 0; o < t.length; o += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = [at(o), at(o + 1), at(o + 2), at(o + 3), at(o + 4), at(o + 5), at(o + 6), at(o + 7), at(o + 8)];
      const v = (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
      volume += v; center[0] += v * (ax + bx + cx) / 4; center[1] += v * (ay + by + cy) / 4; center[2] += v * (az + bz + cz) / 4;
    }
    com = Math.abs(volume) < 1e-9 ? null : center.map(c => c / volume);
  } else {
    com = balancePointByFilling(t.map((_, i) => at(i)), high.map((h, k) => (h - low[k]) / size));
  }
  if (!com) return openSurface;

  // Only points that touch the ground at some lean matter, so keep the lowest per direction.
  const points: number[] = [], seen = new Set<string>();
  for (let o = 0; o < t.length; o += 3) {
    const y = at(o + 1);
    if (y > com[1] + 0.05) continue;
    const key = `${t[o]},${t[o + 1]},${t[o + 2]}`; // triangles share corners, so each point repeats
    if (seen.has(key)) continue;
    seen.add(key);
    points.push(at(o) - com[0], y - com[1], at(o + 2) - com[2]);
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
    let previous = heightAt(0, f), top: number | null = null;
    for (let tilt = 0.5; tilt <= MAX_TILT; tilt += 0.5) {
      const height = heightAt(tilt, f);
      if (height < previous - 1e-9) {
        top ??= tilt - 0.5;
        if (top >= tips) break;
        if (tilt > RESTING_LEAN) { tips = top; break; }
      } else {
        top = null; // it rocked and came to rest nearly upright, so it is still standing
      }
      previous = height;
    }
  }
  return {
    status: "measured", method: exact ? "exact" : "estimated", tipsAtDegrees: tips, balanceHeight: Number((com[1] * size / (high[1] - low[1])).toFixed(2)),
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

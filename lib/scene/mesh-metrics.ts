/**
 * Pure geometry helpers for YIIYA's AR normalizer:
 *  1. Exact deterministic surface-to-triangle shape-change measurement
 *     (symmetric Chamfer & Hausdorff distance normalized by bbox diagonal).
 *  2. Vertex-color (COLOR_0) baking into a compact, seam-free PNG color atlas
 *     for iOS Quick Look compatibility (USDZExporter drops COLOR_0).
 */
import type { Document, Node, Primitive } from "@gltf-transform/core";
import sharp from "sharp";

export type TriangleSoup = {
  /** World-space XYZ positions, length = vertexCount * 3. */
  positions: Float32Array;
  /** Triangle vertex indices, length = triCount * 3. */
  indices: Uint32Array;
  min: [number, number, number];
  max: [number, number, number];
  diagonal: number;
};

export type ShapeChangeMetrics = {
  /** Symmetric mean surface-to-triangle distance divided by bbox diagonal (0.01 = 1%). */
  chamferRatio: number;
  /** Symmetric max surface-to-triangle distance divided by bbox diagonal (0.01 = 1%). */
  hausdorffRatio: number;
  /** Reference bounding-box diagonal in model units. */
  diagonal: number;
};

type Mat4 = number[];

function transformVec3(m: Mat4, x: number, y: number, z: number): [number, number, number] {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14]
  ];
}

/** Extract all triangle primitives in world space from a glTF Document. */
export function extractTriangleSoup(doc: Document): TriangleSoup {
  const posChunks: Float32Array[] = [];
  const idxChunks: Uint32Array[] = [];
  let totalVerts = 0;
  let totalIdx = 0;

  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];

  const emitPrim = (prim: Primitive, world: Mat4) => {
    const mode = prim.getMode();
    if (mode !== 4 && mode !== undefined && mode !== null) return;
    const pos = prim.getAttribute("POSITION");
    if (!pos) return;

    const vCount = pos.getCount();
    if (vCount === 0) return;

    const baseVert = totalVerts;
    const vOut = new Float32Array(vCount * 3);
    const tmp: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < vCount; i += 1) {
      pos.getElement(i, tmp);
      const [wx, wy, wz] = transformVec3(world, tmp[0], tmp[1], tmp[2]);
      vOut[i * 3] = wx;
      vOut[i * 3 + 1] = wy;
      vOut[i * 3 + 2] = wz;
      if (wx < min[0]) min[0] = wx;
      if (wy < min[1]) min[1] = wy;
      if (wz < min[2]) min[2] = wz;
      if (wx > max[0]) max[0] = wx;
      if (wy > max[1]) max[1] = wy;
      if (wz > max[2]) max[2] = wz;
    }

    const idxAcc = prim.getIndices();
    const rawCount = idxAcc ? idxAcc.getCount() : vCount;
    const triCount = Math.floor(rawCount / 3);
    if (triCount === 0) return;

    const iOut = new Uint32Array(triCount * 3);
    for (let i = 0; i < triCount * 3; i += 1) {
      iOut[i] = baseVert + (idxAcc ? idxAcc.getScalar(i) : i);
    }

    posChunks.push(vOut);
    idxChunks.push(iOut);
    totalVerts += vCount;
    totalIdx += triCount * 3;
  };

  const identity: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const root = doc.getRoot();
  const scenes = root.listScenes();
  if (scenes.length > 0) {
    const visit = (node: Node) => {
      const mesh = node.getMesh();
      if (mesh) {
        const world = node.getWorldMatrix() as unknown as Mat4;
        for (const prim of mesh.listPrimitives()) emitPrim(prim, world);
      }
      for (const child of node.listChildren()) visit(child);
    };
    for (const scene of scenes) {
      for (const child of scene.listChildren()) visit(child);
    }
  } else {
    for (const mesh of root.listMeshes()) {
      for (const prim of mesh.listPrimitives()) emitPrim(prim, identity);
    }
  }

  const positions = new Float32Array(totalVerts * 3);
  let pOff = 0;
  for (const chunk of posChunks) {
    positions.set(chunk, pOff);
    pOff += chunk.length;
  }

  const indices = new Uint32Array(totalIdx);
  let iOff = 0;
  for (const chunk of idxChunks) {
    indices.set(chunk, iOff);
    iOff += chunk.length;
  }

  const diagonal =
    totalVerts > 0
      ? Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2])
      : 0;

  return { positions, indices, min, max, diagonal };
}

/** Deterministic area-weighted surface point sampling (R2 quasi-random). */
function sampleSurfacePoints(soup: TriangleSoup, sampleCount: number): Float32Array {
  const triCount = Math.floor(soup.indices.length / 3);
  if (triCount === 0 || sampleCount <= 0) return new Float32Array(0);

  const pos = soup.positions;
  const idx = soup.indices;
  const cumArea = new Float64Array(triCount);
  let totalArea = 0;

  for (let t = 0; t < triCount; t += 1) {
    const ia = idx[t * 3] * 3;
    const ib = idx[t * 3 + 1] * 3;
    const ic = idx[t * 3 + 2] * 3;
    const abx = pos[ib] - pos[ia];
    const aby = pos[ib + 1] - pos[ia + 1];
    const abz = pos[ib + 2] - pos[ia + 2];
    const acx = pos[ic] - pos[ia];
    const acy = pos[ic + 1] - pos[ia + 1];
    const acz = pos[ic + 2] - pos[ia + 2];
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    totalArea += 0.5 * Math.hypot(cx, cy, cz);
    cumArea[t] = totalArea;
  }

  if (totalArea <= 0) return new Float32Array(0);

  const out = new Float32Array(sampleCount * 3);
  // Plastic constant R2 quasi-random sequence for deterministic uniform barycentrics.
  const g = 1.324717957244746;
  const a1 = 1 / g;
  const a2 = 1 / (g * g);

  for (let s = 0; s < sampleCount; s += 1) {
    const target = ((s + 0.5) / sampleCount) * totalArea;
    let lo = 0;
    let hi = triCount - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (cumArea[mid] < target) lo = mid + 1;
      else hi = mid;
    }

    const r1 = (0.5 + a1 * (s + 1)) % 1;
    const r2 = (0.5 + a2 * (s + 1)) % 1;
    const sr1 = Math.sqrt(r1);
    const w0 = 1 - sr1;
    const w1 = sr1 * (1 - r2);
    const w2 = sr1 * r2;

    const ia = idx[lo * 3] * 3;
    const ib = idx[lo * 3 + 1] * 3;
    const ic = idx[lo * 3 + 2] * 3;

    out[s * 3] = w0 * pos[ia] + w1 * pos[ib] + w2 * pos[ic];
    out[s * 3 + 1] = w0 * pos[ia + 1] + w1 * pos[ib + 1] + w2 * pos[ic + 1];
    out[s * 3 + 2] = w0 * pos[ia + 2] + w1 * pos[ib + 2] + w2 * pos[ic + 2];
  }

  return out;
}

/** Exact squared distance from point P to triangle ABC (Ericson Voronoi regions). */
function pointToTriangleDistSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number
): number {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    return apx * apx + apy * apy + apz * apz;
  }

  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    return bpx * bpx + bpy * bpy + bpz * bpz;
  }

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const dx = px - (ax + v * abx);
    const dy = py - (ay + v * aby);
    const dz = pz - (az + v * abz);
    return dx * dx + dy * dy + dz * dz;
  }

  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    return cpx * cpx + cpy * cpy + cpz * cpz;
  }

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const dx = px - (ax + w * acx);
    const dy = py - (ay + w * acy);
    const dz = pz - (az + w * acz);
    return dx * dx + dy * dy + dz * dz;
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const dx = px - (bx + w * (cx - bx));
    const dy = py - (by + w * (cy - by));
    const dz = pz - (bz + w * (cz - bz));
    return dx * dx + dy * dy + dz * dz;
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const dx = px - (ax + abx * v + acx * w);
  const dy = py - (ay + aby * v + acy * w);
  const dz = pz - (az + abz * v + acz * w);
  return dx * dx + dy * dy + dz * dz;
}

type SpatialGrid = {
  soup: TriangleSoup;
  minX: number;
  minY: number;
  minZ: number;
  cellSize: number;
  nx: number;
  ny: number;
  nz: number;
  cells: Map<number, number[]>;
  overflow: number[];
};

function buildTriangleGrid(soup: TriangleSoup, resolution = 24): SpatialGrid {
  const triCount = Math.floor(soup.indices.length / 3);
  const maxSpan = Math.max(
    soup.max[0] - soup.min[0],
    soup.max[1] - soup.min[1],
    soup.max[2] - soup.min[2],
    1e-6
  );
  const cellSize = maxSpan / resolution;
  const inv = 1 / cellSize;
  const minX = soup.min[0];
  const minY = soup.min[1];
  const minZ = soup.min[2];
  const nx = Math.max(1, Math.ceil((soup.max[0] - minX) * inv) + 1);
  const ny = Math.max(1, Math.ceil((soup.max[1] - minY) * inv) + 1);
  const nz = Math.max(1, Math.ceil((soup.max[2] - minZ) * inv) + 1);

  const cells = new Map<number, number[]>();
  const overflow: number[] = [];
  const pos = soup.positions;
  const idx = soup.indices;

  for (let t = 0; t < triCount; t += 1) {
    const ia = idx[t * 3] * 3;
    const ib = idx[t * 3 + 1] * 3;
    const ic = idx[t * 3 + 2] * 3;

    const tMinX = Math.min(pos[ia], pos[ib], pos[ic]);
    const tMaxX = Math.max(pos[ia], pos[ib], pos[ic]);
    const tMinY = Math.min(pos[ia + 1], pos[ib + 1], pos[ic + 1]);
    const tMaxY = Math.max(pos[ia + 1], pos[ib + 1], pos[ic + 1]);
    const tMinZ = Math.min(pos[ia + 2], pos[ib + 2], pos[ic + 2]);
    const tMaxZ = Math.max(pos[ia + 2], pos[ib + 2], pos[ic + 2]);

    const x0 = Math.max(0, Math.min(nx - 1, Math.floor((tMinX - minX) * inv)));
    const x1 = Math.max(0, Math.min(nx - 1, Math.floor((tMaxX - minX) * inv)));
    const y0 = Math.max(0, Math.min(ny - 1, Math.floor((tMinY - minY) * inv)));
    const y1 = Math.max(0, Math.min(ny - 1, Math.floor((tMaxY - minY) * inv)));
    const z0 = Math.max(0, Math.min(nz - 1, Math.floor((tMinZ - minZ) * inv)));
    const z1 = Math.max(0, Math.min(nz - 1, Math.floor((tMaxZ - minZ) * inv)));

    const spanCells = (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1);
    if (spanCells > 64) {
      overflow.push(t);
      continue;
    }

    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) {
        for (let z = z0; z <= z1; z += 1) {
          const key = (x * ny + y) * nz + z;
          let bucket = cells.get(key);
          if (!bucket) {
            bucket = [];
            cells.set(key, bucket);
          }
          bucket.push(t);
        }
      }
    }
  }

  return { soup, minX, minY, minZ, cellSize, nx, ny, nz, cells, overflow };
}

function queryNearestDist(grid: SpatialGrid, px: number, py: number, pz: number): number {
  const { soup, minX, minY, minZ, cellSize, nx, ny, nz, cells, overflow } = grid;
  const pos = soup.positions;
  const idx = soup.indices;
  const inv = 1 / cellSize;

  const gx = Math.max(0, Math.min(nx - 1, Math.floor((px - minX) * inv)));
  const gy = Math.max(0, Math.min(ny - 1, Math.floor((py - minY) * inv)));
  const gz = Math.max(0, Math.min(nz - 1, Math.floor((pz - minZ) * inv)));

  let bestSq = Infinity;

  const evalTri = (t: number) => {
    const ia = idx[t * 3] * 3;
    const ib = idx[t * 3 + 1] * 3;
    const ic = idx[t * 3 + 2] * 3;
    const dSq = pointToTriangleDistSq(
      px, py, pz,
      pos[ia], pos[ia + 1], pos[ia + 2],
      pos[ib], pos[ib + 1], pos[ib + 2],
      pos[ic], pos[ic + 1], pos[ic + 2]
    );
    if (dSq < bestSq) bestSq = dSq;
  };

  for (const t of overflow) evalTri(t);

  const maxR = Math.max(nx, ny, nz);
  for (let r = 0; r <= maxR; r += 1) {
    if (r > 1) {
      const lowerBound = (r - 1) * cellSize;
      if (bestSq <= lowerBound * lowerBound) break;
    }

    const x0 = Math.max(0, gx - r);
    const x1 = Math.min(nx - 1, gx + r);
    const y0 = Math.max(0, gy - r);
    const y1 = Math.min(ny - 1, gy + r);
    const z0 = Math.max(0, gz - r);
    const z1 = Math.min(nz - 1, gz + r);

    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) {
        for (let z = z0; z <= z1; z += 1) {
          if (
            r > 0 &&
            Math.abs(x - gx) < r &&
            Math.abs(y - gy) < r &&
            Math.abs(z - gz) < r
          ) {
            continue;
          }
          const bucket = cells.get((x * ny + y) * nz + z);
          if (!bucket) continue;
          for (const t of bucket) evalTri(t);
        }
      }
    }
  }

  return Number.isFinite(bestSq) ? Math.sqrt(bestSq) : 0;
}

/**
 * Measure symmetric surface-to-triangle Chamfer and Hausdorff distance
 * normalized by the pre-decimation bounding-box diagonal.
 */
export function measureShapeChange(
  before: TriangleSoup,
  after: TriangleSoup,
  sampleCount = 1024
): ShapeChangeMetrics {
  const diag = before.diagonal;
  if (diag <= 0 || before.indices.length === 0 || after.indices.length === 0) {
    return { chamferRatio: 0, hausdorffRatio: 0, diagonal: diag };
  }

  const ptsA = sampleSurfacePoints(before, sampleCount);
  const ptsB = sampleSurfacePoints(after, sampleCount);
  const nA = Math.floor(ptsA.length / 3);
  const nB = Math.floor(ptsB.length / 3);
  if (nA === 0 || nB === 0) {
    return { chamferRatio: 0, hausdorffRatio: 0, diagonal: diag };
  }

  const gridA = buildTriangleGrid(before);
  const gridB = buildTriangleGrid(after);

  let sumAB = 0;
  let maxAB = 0;
  for (let i = 0; i < nA; i += 1) {
    const d = queryNearestDist(gridB, ptsA[i * 3], ptsA[i * 3 + 1], ptsA[i * 3 + 2]);
    sumAB += d;
    if (d > maxAB) maxAB = d;
  }

  let sumBA = 0;
  let maxBA = 0;
  for (let i = 0; i < nB; i += 1) {
    const d = queryNearestDist(gridA, ptsB[i * 3], ptsB[i * 3 + 1], ptsB[i * 3 + 2]);
    sumBA += d;
    if (d > maxBA) maxBA = d;
  }

  const chamfer = 0.5 * (sumAB / nA + sumBA / nB);
  const hausdorff = Math.max(maxAB, maxBA);

  return {
    chamferRatio: chamfer / diag,
    hausdorffRatio: hausdorff / diag,
    diagonal: diag
  };
}

// -----------------------------------------------------------------------------
// Vertex-color (COLOR_0) -> baseColorTexture baking for iOS Quick Look
// -----------------------------------------------------------------------------

function linearToSrgbByte(linear: number): number {
  const clamped = Math.max(0, Math.min(1, linear));
  const srgb =
    clamped <= 0.0031308
      ? clamped * 12.92
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(srgb * 255)));
}

/**
 * Bake COLOR_0 vertex colors into a compact, seam-free PNG baseColorTexture
 * for primitives that lack a baseColorTexture. Preserves exact triangle hues
 * via 2x2 solid color blocks so bilinear filtering and mipmaps never bleed.
 */
export async function bakeVertexColorsToTexture(
  doc: Document,
  options: { maxAtlasPx?: number } = {}
): Promise<{ bakedPrimitives: number; atlasSizePx: number | null }> {
  const maxAtlasPx = options.maxAtlasPx ?? 512;
  const blockPx = 4;
  const maxCells = Math.floor(maxAtlasPx / blockPx) * Math.floor(maxAtlasPx / blockPx);

  const root = doc.getRoot();
  const buffer = root.listBuffers()[0] ?? doc.createBuffer();
  let bakedPrimitives = 0;
  let maxAtlasUsed: number | null = null;

  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mode = prim.getMode();
      if (mode !== 4 && mode !== undefined && mode !== null) continue;

      const colorAcc = prim.getAttribute("COLOR_0");
      const posAcc = prim.getAttribute("POSITION");
      if (!colorAcc || !posAcc) continue;

      const existingMat = prim.getMaterial();
      if (existingMat?.getBaseColorTexture()) continue;

      const normAcc = prim.getAttribute("NORMAL");
      const idxAcc = prim.getIndices();
      const rawCount = idxAcc ? idxAcc.getCount() : posAcc.getCount();
      const triCount = Math.floor(rawCount / 3);
      if (triCount === 0) continue;

      const colorComps = colorAcc.getElementSize();
      const c0 = new Array<number>(colorComps).fill(1);
      const c1 = new Array<number>(colorComps).fill(1);
      const c2 = new Array<number>(colorComps).fill(1);

      // Compute per-triangle sRGB color, quantizing cleanly to fit in the atlas.
      const triRgb = new Uint8Array(triCount * 3);
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      for (let t = 0; t < triCount; t += 1) {
        const i0 = idxAcc ? idxAcc.getScalar(t * 3) : t * 3;
        const i1 = idxAcc ? idxAcc.getScalar(t * 3 + 1) : t * 3 + 1;
        const i2 = idxAcc ? idxAcc.getScalar(t * 3 + 2) : t * 3 + 2;
        colorAcc.getElement(i0, c0);
        colorAcc.getElement(i1, c1);
        colorAcc.getElement(i2, c2);
        const r = linearToSrgbByte((c0[0] + c1[0] + c2[0]) / 3);
        const g = linearToSrgbByte((c0[1] + c1[1] + c2[1]) / 3);
        const b = linearToSrgbByte((c0[2] + c1[2] + c2[2]) / 3);
        triRgb[t * 3] = r;
        triRgb[t * 3 + 1] = g;
        triRgb[t * 3 + 2] = b;
        sumR += r;
        sumG += g;
        sumB += b;
      }
      const meanR = Math.round(sumR / triCount);
      const meanG = Math.round(sumG / triCount);
      const meanB = Math.round(sumB / triCount);

      // Try progressively coarser quantization steps until unique colors fit.
      let palette: Array<[number, number, number]> = [];
      let triPaletteIdx = new Uint32Array(triCount);
      for (const step of [4, 8, 16, 32]) {
        const map = new Map<number, number>();
        const pal: Array<[number, number, number]> = [];
        const idxs = new Uint32Array(triCount);
        for (let t = 0; t < triCount; t += 1) {
          const qr = Math.min(255, Math.round(triRgb[t * 3] / step) * step);
          const qg = Math.min(255, Math.round(triRgb[t * 3 + 1] / step) * step);
          const qb = Math.min(255, Math.round(triRgb[t * 3 + 2] / step) * step);
          const key = (qr << 16) | (qg << 8) | qb;
          let pIdx = map.get(key);
          if (pIdx === undefined) {
            pIdx = pal.length;
            map.set(key, pIdx);
            pal.push([qr, qg, qb]);
          }
          idxs[t] = pIdx;
        }
        palette = pal;
        triPaletteIdx = idxs;
        if (pal.length <= maxCells) break;
      }

      // Smallest power-of-two square atlas where each color gets a 4x4 solid block.
      let atlasSize = 64;
      while (
        atlasSize < maxAtlasPx &&
        (atlasSize / blockPx) * (atlasSize / blockPx) < palette.length
      ) {
        atlasSize *= 2;
      }
      const cellsPerRow = atlasSize / blockPx;
      const pixels = Buffer.alloc(atlasSize * atlasSize * 3);
      // Fill unused cells with mean mesh color (never pure white) so mipmaps never wash out.
      for (let i = 0; i < pixels.length; i += 3) {
        pixels[i] = meanR;
        pixels[i + 1] = meanG;
        pixels[i + 2] = meanB;
      }

      const usedCount = Math.min(palette.length, cellsPerRow * cellsPerRow);
      for (let pIdx = 0; pIdx < usedCount; pIdx += 1) {
        const [r, g, b] = palette[pIdx];
        const col = pIdx % cellsPerRow;
        const row = Math.floor(pIdx / cellsPerRow);
        const px0 = col * blockPx;
        const py0 = row * blockPx;
        for (let dy = 0; dy < blockPx; dy += 1) {
          for (let dx = 0; dx < blockPx; dx += 1) {
            const off = ((py0 + dy) * atlasSize + (px0 + dx)) * 3;
            pixels[off] = r;
            pixels[off + 1] = g;
            pixels[off + 2] = b;
          }
        }
      }

      const pngBytes = await sharp(pixels, {
        raw: { width: atlasSize, height: atlasSize, channels: 3 }
      })
        .png({ compressionLevel: 9 })
        .toBuffer();

      // Unweld per triangle so every corner samples the exact centre of its 4x4 block.
      // Always populate NORMAL (computing unit face normals if missing) because Three.js
      // USDZExporter writes (0, 0, 0) for missing normals, which breaks Quick Look shading.
      const outVerts = triCount * 3;
      const outPos = new Float32Array(outVerts * 3);
      const outNorm = new Float32Array(outVerts * 3);
      const outUv = new Float32Array(outVerts * 2);
      const p0: [number, number, number] = [0, 0, 0];
      const p1: [number, number, number] = [0, 0, 0];
      const p2: [number, number, number] = [0, 0, 0];
      const nTmp: [number, number, number] = [0, 0, 0];

      for (let t = 0; t < triCount; t += 1) {
        const pIdx = Math.min(triPaletteIdx[t], usedCount - 1);
        const col = pIdx % cellsPerRow;
        const row = Math.floor(pIdx / cellsPerRow);
        const u = (col * blockPx + blockPx * 0.5) / atlasSize;
        const v = (row * blockPx + blockPx * 0.5) / atlasSize;

        const src0 = idxAcc ? idxAcc.getScalar(t * 3) : t * 3;
        const src1 = idxAcc ? idxAcc.getScalar(t * 3 + 1) : t * 3 + 1;
        const src2 = idxAcc ? idxAcc.getScalar(t * 3 + 2) : t * 3 + 2;
        posAcc.getElement(src0, p0);
        posAcc.getElement(src1, p1);
        posAcc.getElement(src2, p2);

        let fnx = 0;
        let fny = 1;
        let fnz = 0;
        if (!normAcc) {
          const abx = p1[0] - p0[0], aby = p1[1] - p0[1], abz = p1[2] - p0[2];
          const acx = p2[0] - p0[0], acy = p2[1] - p0[1], acz = p2[2] - p0[2];
          const cx = aby * acz - abz * acy;
          const cy = abz * acx - abx * acz;
          const cz = abx * acy - aby * acx;
          const len = Math.hypot(cx, cy, cz);
          if (len > 1e-12) {
            fnx = cx / len;
            fny = cy / len;
            fnz = cz / len;
          }
        }

        const corners: Array<[number, [number, number, number]]> = [
          [src0, p0],
          [src1, p1],
          [src2, p2]
        ];
        for (let k = 0; k < 3; k += 1) {
          const [srcIdx, p] = corners[k];
          const dstVert = t * 3 + k;
          outPos[dstVert * 3] = p[0];
          outPos[dstVert * 3 + 1] = p[1];
          outPos[dstVert * 3 + 2] = p[2];
          if (normAcc) {
            normAcc.getElement(srcIdx, nTmp);
            outNorm[dstVert * 3] = nTmp[0];
            outNorm[dstVert * 3 + 1] = nTmp[1];
            outNorm[dstVert * 3 + 2] = nTmp[2];
          } else {
            outNorm[dstVert * 3] = fnx;
            outNorm[dstVert * 3 + 1] = fny;
            outNorm[dstVert * 3 + 2] = fnz;
          }
          outUv[dstVert * 2] = u;
          outUv[dstVert * 2 + 1] = v;
        }
      }

      prim.setIndices(null);
      prim.setAttribute(
        "POSITION",
        doc.createAccessor().setType("VEC3").setArray(outPos).setBuffer(buffer)
      );
      prim.setAttribute(
        "NORMAL",
        doc.createAccessor().setType("VEC3").setArray(outNorm).setBuffer(buffer)
      );
      prim.setAttribute(
        "TEXCOORD_0",
        doc.createAccessor().setType("VEC2").setArray(outUv).setBuffer(buffer)
      );
      prim.setAttribute("COLOR_0", null);

      const tex = doc
        .createTexture("yiiya_vertex_colors")
        .setMimeType("image/png")
        .setImage(new Uint8Array(pngBytes));

      const mat = existingMat ?? doc.createMaterial("yiiya_vertex_color_mat");
      mat.setBaseColorTexture(tex);
      mat.setBaseColorFactor([1, 1, 1, 1]);
      // Bare trimesh/InstantMesh materials omit pbrMetallicRoughness, which
      // defaults to metallic=1, roughness=1; make dielectric for matte AR color.
      if (
        !mat.getMetallicRoughnessTexture() &&
        mat.getMetallicFactor() === 1 &&
        mat.getRoughnessFactor() === 1
      ) {
        mat.setMetallicFactor(0);
        mat.setRoughnessFactor(0.85);
      }
      prim.setMaterial(mat);

      bakedPrimitives += 1;
      maxAtlasUsed = maxAtlasUsed === null ? atlasSize : Math.max(maxAtlasUsed, atlasSize);
    }
  }

  return { bakedPrimitives, atlasSizePx: maxAtlasUsed };
}

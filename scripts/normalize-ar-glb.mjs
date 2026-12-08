#!/usr/bin/env node
/**
 * YIIYA AR GLB Normalizer CLI.
 *
 * Thin CLI wrapper around `normalizeGlbForAr()` in `lib/scene/glb-optimizer.ts`
 * so the CLI, `/api/3d/convert`, and unit tests always execute the exact same code.
 *
 * Usage:
 *   node scripts/normalize-ar-glb.mjs <input.glb | input-dir> -o <out.glb | out-dir>
 *
 * Options:
 *   -o, --out <path>            Output file or directory (required)
 *   --profile <high|safe>       AR budget profile (default: high)
 *   --bake-vertex-colors        Bake COLOR_0 into a small PNG texture for iOS Quick Look
 *   --max-triangles <n>         Optional triangle budget override
 *   --max-texture-px <n>        Max texture pixel dimension (default: 2048)
 *   --max-shape-change <ratio>  Max symmetric Chamfer / bbox diagonal (default: 0.01)
 *   --target-meters <n>         Optional target longest side in metres
 *   --no-ground                 Skip translating min.y to 0
 *   --report <path.json>        Write before/after JSON report
 */
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const opts = {
    input: "",
    out: "",
    arProfile: "high",
    bakeVertexColors: false,
    maxTriangles: undefined,
    maxTexturePx: 2048,
    maxShapeChangeRatio: 0.01,
    targetMaxMeters: undefined,
    groundToZero: true,
    report: ""
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "-o" || a === "--out") opts.out = argv[++i] ?? "";
    else if (a === "--profile") opts.arProfile = argv[++i] === "safe" ? "safe" : "high";
    else if (a === "--bake-vertex-colors") opts.bakeVertexColors = true;
    else if (a === "--max-triangles") opts.maxTriangles = Number(argv[++i]);
    else if (a === "--max-texture-px") opts.maxTexturePx = Number(argv[++i]);
    else if (a === "--max-shape-change") opts.maxShapeChangeRatio = Number(argv[++i]);
    else if (a === "--target-meters") opts.targetMaxMeters = Number(argv[++i]);
    else if (a === "--no-ground") opts.groundToZero = false;
    else if (a === "--report") opts.report = argv[++i] ?? "";
    else if (a === "-h" || a === "--help") {
      console.log(
        "Usage: node scripts/normalize-ar-glb.mjs <input.glb|dir> -o <out.glb|dir> [--profile high|safe] [--bake-vertex-colors] [--max-triangles N] [--max-texture-px 2048] [--max-shape-change 0.01] [--target-meters N] [--no-ground] [--report out.json]"
      );
      process.exit(0);
    } else if (!opts.input) {
      opts.input = a;
    }
  }

  if (!opts.input || !opts.out) {
    console.error("Error: provide <input> and -o <output>. Run with --help for usage.");
    process.exit(64);
  }
  return opts;
}

async function loadOptimizerModule() {
  const cacheRoot = join(REPO_ROOT, "node_modules", ".cache");
  await mkdir(cacheRoot, { recursive: true });
  const tempDir = await mkdtemp(join(cacheRoot, "yiiya-ar-cli-"));
  const outfile = join(tempDir, "glb-optimizer.mjs");
  await build({
    entryPoints: [join(REPO_ROOT, "lib/scene/glb-optimizer.ts")],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    tsconfig: join(REPO_ROOT, "tsconfig.json"),
    absWorkingDir: REPO_ROOT
  });
  const mod = await import(pathToFileURL(outfile).href);
  return {
    mod,
    cleanup: () => rm(tempDir, { recursive: true, force: true })
  };
}

async function collectGlbs(dir) {
  const results = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectGlbs(full)));
    } else if (extname(entry.name).toLowerCase() === ".glb") {
      results.push(full);
    }
  }
  return results.sort();
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { mod, cleanup } = await loadOptimizerModule();
  try {
    const { normalizeGlbForAr } = mod;
    const inAbs = resolve(opts.input);
    const outAbs = resolve(opts.out);
    const st = await stat(inAbs);

    const jobs = st.isDirectory()
      ? (await collectGlbs(inAbs)).map((file) => ({
          inPath: file,
          outPath: join(outAbs, relative(inAbs, file))
        }))
      : [{ inPath: inAbs, outPath: outAbs }];

    if (jobs.length === 0) {
      console.error("No .glb files found in:", inAbs);
      process.exit(1);
    }

    const results = [];
    const failures = [];

    for (const { inPath, outPath } of jobs) {
      try {
        const raw = await readFile(inPath);
        const r = await normalizeGlbForAr(raw, {
          arProfile: opts.arProfile,
          bakeVertexColors: opts.bakeVertexColors,
          maxTriangles: opts.maxTriangles,
          maxTexturePx: opts.maxTexturePx,
          maxShapeChangeRatio: opts.maxShapeChangeRatio,
          targetMaxMeters: opts.targetMaxMeters,
          groundToZero: opts.groundToZero
        });

        await mkdir(dirname(outPath), { recursive: true });
        await writeFile(outPath, r.glb);

        const summary = {
          input: inPath,
          output: outPath,
          arProfile: r.arProfile,
          decimated: r.decimated,
          bytesBefore: r.bytesBefore,
          bytesAfter: r.bytesAfter,
          trisBefore: r.trianglesBefore,
          trisAfter: r.trianglesAfter,
          originOffsetBefore: r.originOffsetBefore,
          originOffsetAfter: r.originOffsetAfter,
          hasVertexColorsBefore: r.hasVertexColorsBefore,
          hasVertexColorsAfter: r.hasVertexColorsAfter,
          vertexColorsBaked: r.vertexColorsBaked,
          shapeChangeChamferRatio: r.shapeChangeChamferRatio,
          shapeChangeHausdorffRatio: r.shapeChangeHausdorffRatio
        };
        results.push(summary);

        const mbBefore = (r.bytesBefore / 1e6).toFixed(2);
        const mbAfter = (r.bytesAfter / 1e6).toFixed(2);
        const yBefore = r.originOffsetBefore === null ? "n/a" : r.originOffsetBefore.toFixed(2);
        const yAfter = r.originOffsetAfter === null ? "n/a" : r.originOffsetAfter.toFixed(2);
        const sc =
          r.shapeChangeChamferRatio === null
            ? "none"
            : `chamfer=${(r.shapeChangeChamferRatio * 100).toFixed(3)}% hausdorff=${((r.shapeChangeHausdorffRatio ?? 0) * 100).toFixed(3)}%`;
        console.log(
          `OK  ${relative(process.cwd(), outPath) || outPath} | profile=${r.arProfile} | tris ${r.trianglesBefore} -> ${r.trianglesAfter} | MB ${mbBefore} -> ${mbAfter} | minY/h ${yBefore} -> ${yAfter} | COLOR_0=${r.hasVertexColorsBefore}->${r.hasVertexColorsAfter} baked=${r.vertexColorsBaked} | shape=${sc}`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        failures.push({ input: inPath, error: msg });
        console.error(`ERR ${inPath}: ${msg}`);
      }
    }

    if (opts.report) {
      await mkdir(dirname(resolve(opts.report)), { recursive: true });
      await writeFile(
        resolve(opts.report),
        JSON.stringify({ processed: results.length, errors: failures.length, results, failures }, null, 2)
      );
    }

    console.log(`\nDone: ${results.length} normalized, ${failures.length} failed.`);
    if (failures.length > 0) process.exit(1);
  } finally {
    await cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

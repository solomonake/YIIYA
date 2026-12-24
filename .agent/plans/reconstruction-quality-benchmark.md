# Reconstruction-quality benchmark

## Goal

Turn the existing anonymous model race (`scripts/run-model-race.ts`) into a
repeatable reconstruction-quality benchmark that runs from one command, scores
real GLB outputs with metrics already in the repo, records runtime when
measured, and writes a markdown report. Never invent scores.

## Constraints

- Local GPU is absent. Hugging Face Spaces for TRELLIS.2, Hunyuan3D-2, SF3D,
  and InstantMesh were reachable and RUNNING at investigation time.
- No race GLBs are checked into this clone. Saved artifacts that do exist:
  `public/models/dinoring-reconstructed.glb` (RealityKit, 48-view DinoRing) and
  Photo Studio mug GLBs (not race models).
- Metrics already available: `inspectGlbBuffer`, `evaluateQualityReward`,
  `assessGlb`, `silhouetteMetrics`, race `elapsed_seconds`.
- Additional metric only if computed from real outputs: uncalibrated
  silhouette IoU after bounding-box alignment, plus degenerate-triangle count
  from decoded triangles.
- Photo fidelity stays unassessed. No automatic ranking or promotion.

## Files

- Create `lib/benchmark/reconstruction-quality.ts` — score one GLB.
- Create `lib/benchmark/reconstruction-report.ts` — JSON + markdown report.
- Create `lib/benchmark/*.test.ts` — metric and report tests.
- Create `scripts/benchmark-reconstruction.ts` — one-command runner.
- Create `docs/RECONSTRUCTION_QUALITY_BENCHMARK.md` — how to run.
- Modify `package.json` — `benchmark:reconstruction`.
- Write the actual-run report under `docs/benchmarks/`.

## Runner behavior

Default command scores saved outputs:

1. Race artifacts in `--artifacts` (or a previous live output directory):
   `{trellis2,hunyuan2,sf3d,instantmesh}.glb` plus optional `*-result.json`.
2. If a race GLB is missing, record `not_run` / `missing_artifact` and leave
   scores null.
3. Optionally score labeled repo reference GLBs separately so they are never
   presented as race-model results.
4. If `--live` is set, run the existing anonymous public race first, then
   score whatever GLBs it actually wrote.

## Verification

- `vitest` on the new tests
- `npm run typecheck`
- one actual `npm run benchmark:reconstruction` producing the report

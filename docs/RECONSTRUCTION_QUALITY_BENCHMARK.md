# Reconstruction-quality benchmark

This is the repeatable follow-on to `scripts/run-model-race.ts`. The race still
compares TRELLIS.2, Hunyuan3D-2, SF3D, and InstantMesh. The benchmark scores
whatever GLB artifacts actually exist and writes a markdown report.

## One command

```bash
npm run benchmark:reconstruction
```

That command:

1. Ensures the public Middlebury DinoRing photo `dinoR0001.png` is present and
   matches the race input hash.
2. Scores saved race artifacts from `--artifacts DIR`, or from
   `fixtures/reconstruction-benchmark/race-001` when that directory holds a
   previous race `results.json`.
3. Scores repository reference GLBs separately, so they are never labeled as
   race-model results.
4. Writes `outputs/reconstruction-benchmark/report.md` and `report.json`.

Live generation is opt-in, anonymous, and uses the existing public Spaces:

```bash
npm run benchmark:reconstruction -- --live --out outputs/reconstruction-benchmark-live
```

`--live` needs a new output directory. It does not load `.env` credentials and
does not fall back to paid providers.

## Metrics

Recorded from real files only:

- `inspectGlbBuffer` triangle counts and geometry metadata
- `evaluateQualityReward` (`mesh-metadata-v1`)
- `assessGlb` (`yiiya-glb-v1`)
- Degenerate triangle count from decoded world-space triangles
- Uncalibrated silhouette IoU against the DinoRing photo, using the project's
  dark-background threshold and `silhouetteMetrics`
- Generation runtime from the race result JSON, when a live or saved race ran
- Local scoring runtime

Photo fidelity, unseen surfaces, watertightness, and physical scale stay
unassessed. Failures and missing artifacts have blank scores.

## Saved outputs in this repository

This clone does not include TRELLIS.2 / Hunyuan3D-2 / SF3D / InstantMesh GLBs.
It does include:

- `public/models/dinoring-reconstructed.glb` — RealityKit reconstruction from
  48 DinoRing photos
- `public/photo-lab/mug/baseline.glb` and `candidate.glb` — Photo Studio mug
  meshes from a different subject

A run report from the current environment is in
`docs/benchmarks/reconstruction-quality.md`.

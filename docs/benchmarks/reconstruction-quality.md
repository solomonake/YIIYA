# Reconstruction-quality benchmark

Recorded: 2026-12-24T10:00:48.884Z
Command: `npm run benchmark:reconstruction -- --out outputs/reconstruction-benchmark --report docs/benchmarks/reconstruction-quality.md`
Mode: saved-outputs
Live generation attempted: yes
Input: Public Middlebury DinoRing dinoR0001.png
Input SHA-256: 563f5da21b7914f80d3ba0413d27870159ca0d6ea5e9c2d5cfa1ad17a8f16797

Scores come only from artifacts that were actually present. A missing,
failed, or unrun model has no quality score. Photo fidelity is not assessed.
No model is promoted from these numbers.

## Race models

| Model | Status | Attempted | Generation s | Triangles | Metadata reward | Acceptance | Degenerate tris | Median silhouette IoU | Best axis IoU |
|---|---|---|---:|---:|---:|---|---:|---:|---:|
| TRELLIS.2 | failed | yes | 0.843 | — | — | — | — | — | — |
| Hunyuan3D-2 | failed | yes | 0.392 | — | — | — | — | — | — |
| SF3D | failed | yes | 0.541 | — | — | — | — | — | — |
| InstantMesh | failed | yes | 1.524 | — | — | — | — | — | — |

### Race notes

- TRELLIS.2: failed; error: Hugging Face quota or rate limit reached. Try again when your allowance resets.; no artifact hash
- Hunyuan3D-2: failed; error: Hugging Face quota or rate limit reached. Try again when your allowance resets.; no artifact hash
- SF3D: failed; error: Hugging Face quota or rate limit reached. Try again when your allowance resets.; no artifact hash
- InstantMesh: failed; error: Hugging Face quota or rate limit reached. Try again when your allowance resets.; no artifact hash

Models attempted: TRELLIS.2, Hunyuan3D-2, SF3D, InstantMesh
Models not attempted: none
Models with scored artifacts: none

## Saved reference artifacts

These files are scored because they exist in the repository or a saved-output
directory. They are not TRELLIS.2, Hunyuan3D-2, SF3D, or InstantMesh race results.

| Artifact | Status | Triangles | Metadata reward | Acceptance | Degenerate tris | Median silhouette IoU | Best axis IoU | Scoring s |
|---|---|---:|---:|---|---:|---:|---:|---:|
| DinoRing RealityKit reconstruction | scored | 4838 | 1.0000 | accepted | 0 | 0.5449 | 0.7168 | 0.210 |
| Photo Studio mug baseline | scored | 24420 | 1.0000 | accepted | 0 | — | — | 0.153 |
| Photo Studio mug candidate | scored | 76388 | 0.8000 | accepted | 26 | — | — | 0.426 |

- DinoRing RealityKit reconstruction: public/models/dinoring-reconstructed.glb; sha256 655cde213fc7defdb1f72447bbc38bce24699a8da55aa71f89dfcbca11b63394
- Photo Studio mug baseline: public/photo-lab/mug/baseline.glb; sha256 4fb34fe5ed9ae2ca97d9295d1e3e3ffbe69d4933eb04255be69a628b3dd6f157
- Photo Studio mug candidate: public/photo-lab/mug/candidate.glb; sha256 fce2713b8ea3107b05c8b9c2eeb6c681302af808874bb0cdef97e88592fc31a8

## Limitations

- TRELLIS.2, Hunyuan3D-2, SF3D, and InstantMesh need remote Hugging Face GPUs; this environment has no local GPU.
- A failed or missing race artifact is not given a quality score.
- Metadata reward is mesh-metadata-v1 usability, not photo likeness.
- Silhouette IoU uses uncalibrated axis-aligned projections and uniform bounding-box alignment.
- Photo Studio mug artifacts are scored without a DinoRing silhouette because their photos are a different subject.
- The DinoRing RealityKit GLB is a 48-view reconstruction, not a single-image race model.
- No automatic promotion or visual winner is declared.

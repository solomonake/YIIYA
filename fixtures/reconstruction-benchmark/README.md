# Saved race outputs

`race-001/` holds the JSON records from an anonymous public model-race attempt
on 2026-12-24. TRELLIS.2, Hunyuan3D-2, SF3D, and InstantMesh were all submitted
and all failed with a Hugging Face quota error. No GLB artifacts were written.

`npm run benchmark:reconstruction` reads this directory when `--artifacts` is
omitted, then scores repository reference GLBs separately.

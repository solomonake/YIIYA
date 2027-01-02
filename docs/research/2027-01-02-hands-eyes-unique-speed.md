# Hands, eyes, uniqueness, speed: research note

Date: 2 January 2027. Labels: **Measured** is what a paper or vendor page reports. **Our inference** is mine and is untested.

## Answer first

1. Do not ask a whole-body generator for fingers. Build hands and feet as separate parts from a free parametric body, then join them at the wrist and ankle.
2. The main cause is fused nearby surfaces plus too few samples on thin parts. Chamfer distance does not show it, so measure finger separation directly.
3. Two Apache 2.0 bases fit: GNM (head, eyes, teeth, plus a preview body with hands) and MHR (body with hands, runs on CPU). MANO bars commercial use.
4. Build each eye as two spheres with a corneal bulge, a recessed iris and fitted lids. I found no paper that measures cartoon eye appeal, so we need our own blind test.
5. A random seed does not prove uniqueness. Keep a registry of every shipped part and reject near matches before delivery.
6. For shape matching, use Light Field Distance and Uni3D. DINOv2 found only 20.1% of 3D near duplicates, against 78.4% for Light Field Distance.
7. Paper speed is not delivered speed. TRELLIS.2 reports about 3 to 60 s on an H100; another team timed 69.9 s from image to textured mesh on an H200.
8. Start routing with plain rules by asset class. I found no paper that routes between 3D generators by predicted quality, so there is no proven recipe to copy.
9. Cap the loop at one local repair, then pick another candidate or decline. In one 2026 benchmark, longer agent runs had more defects, not fewer.
10. Use geometry checks to reject broken parts and blind human picks to rank good ones. Neither mesh statistics nor vision judges are safe alone.

## 1. Hands, feet and legs

### Why they fail

**Measured**
- Generators that define shape in 3D space merge surfaces that sit close together. AtlasField shows a hand fused to a pocket. All the 3D-space autoencoders it tested joined over 80% of the point pairs that should stay apart; its own stayed under 1% (2612.08203).
- The best Chamfer distance in that test belonged to TRELLIS.2, which still fused surfaces. A good Chamfer score can hide a fused hand (2612.08203).
- Voxel tokens break thin structures. SILSA reports 9.2% lower Betti error and 70% fewer tokens with slice tokens (2610.02201).
- Detail is not spread evenly. Thin parts, holes and junctions need finer cells than broad surfaces (2612.32727).
- Uniform surface sampling undertrains sparse bones such as fingers (2504.12451). Sampling hands more densely gave more accurate finger bones (2411.18197).
- Text-to-3D by score distillation fails on hands because of joints, view confusion and self-occlusion (2604.04425).

**Our inference:** feet fail for the same reasons (toes, soles, shoes touching the ground). I found almost no foot-specific evidence, so treat feet as an open question.

### What measurably helps

| Fix | Measured result | Limit |
|---|---|---|
| Parametric hand prior | HandDreamer starts from MANO and adds skeleton and shape guidance to correct hand geometry (2604.04425) | MANO terms bar commercial use |
| Separate hand crops | SAM 3D Body uses a separate hand decoder because body and hand need different resolution (2602.15989). UniBody gets there with one decoder and two small hand crops, 1.8x faster than Fast SAM 3D Body for one person (2612.24195) | These recover human pose. They do not generate stylised hands |
| Part-aware generation | PartRAG: Chamfer 0.1726 to 0.1528, F-score 0.7472 to 0.844 (2602.17033) | General objects, not hands |
| Local refinement | Retire3D adds fine cells only where needed and keeps fidelity at 0.927, against 0.634 for another speed-up method on Direct3D-S2 (2612.32727). UltraShape refines around coarse voxels (2512.21185) | UltraShape data prep thickens thin parts. Its licence excludes the EU, UK and South Korea |
| Fix the picture first | HandRefiner repaints only the hand region using a fitted hand mesh (2311.17957). Region-level diagnosis beats one global score for malformed limbs (2610.17882) | 2D results. The gain after lifting to 3D is not shown |
| Edge loops | LCQRemesh reproduces 36.0% of artist loops, 10 points above the best baseline (2612.14255) | 64% of artist loops are still missed |
| Skin weight refinement | PIS on 98 rigged models: fragility down 35.5%, ARAP energy down 39.3%, area distortion down 43.2%. 93.9% improved on all four measures (2612.10443) | 36.1 s per model on one H200, no human study, cannot fix a wrong skeleton |
| Topology training | TopoFT cuts open walls in slicing from 15.7 to 22.9% down to 8.0 to 14.5% (2612.36843) | Needs GPU training. Not a hand fix |

**Automatic rigging.** UniRig has an MIT repo, but the released checkpoint is the Articulation-XL2.0 one; the full Rig-XL and VRoid checkpoints were still listed as pending. Make-It-Animatable has an MIT repo and reports under 1 s per humanoid. Four of 102 meshes failed in UniRig in the PIS study, from non-manifold geometry or a single bone.

**TRELLIS.3** (2612.49085, 30 December 2026) is the closest published match to our plan: one model for whole shape, parts, completion and local edits, run by an agent that inspects results. The paper describes the agent spotting fused fingers and re-carving them. Code is MIT, but weights were not released when checked, and it needs Linux and NVIDIA.

### Decisions to test this week (our inference)
- **D1.** Cut at the wrist and ankle. Attach a seeded hand or foot from MHR, GNM Body or our own procedural builder. Vary finger count, length, thickness, taper, nail, pad and pose.
- **D2.** Add a hand probe: number of separate finger sections across three palm-to-tip slices, minimum finger gap, minimum finger thickness, and ray tests for fingers inside the body.
- **D3.** Ask for an A-pose, open palms and hands clear of the body before lifting any picture to 3D.
- **D4.** Weld and remesh only the joining ring. Leave the rest of the mesh alone.
- **D5.** Run a fixed bend test at finger, wrist, elbow, knee and ankle, before and after weight refinement.

## 2. Eyes and faces

### How they are built

**Measured or documented**
- **GNM Head** is the most useful open recipe (2607.23687). A large scleral sphere and a smaller corneal sphere share an optical axis, with a smoothed join.
  - Scleral radius is fixed at about 14.6 mm so the lids always fit.
  - Limbus radius is drawn from mean 6.0 mm, standard deviation 0.44 mm. Cornea radius is mean 8.5 mm, standard deviation 0.73 mm.
  - Outer and inner eye meshes are separate, and one control drives pupil size. Cornea curvature shapes the glints.
- AniEyelid uses eyeball position and rotation, with a contact loss, to make lids sit on the eye (2410.01360).
- RigAnyFace rigs heads with disconnected pieces such as eyeballs, including non-human heads (2511.18601). SOAP does stylised heads with eyeballs and teeth (2505.05022).
- Without loops around the eyes and mouth, lids tear when animated (2612.14255).
- Unity's eye documentation uses two material layers, cornea over sclera and iris, with refraction, caustics, pupil dilation and a dark limbal ring ([Unity HDRP 17](https://docs.unity3d.com/Packages/com.unity.render-pipelines.high-definition@17.0/manual/understand-eyes.html)).
- For printed artificial eyes, small networks can make iris colour and iris relief. The relief network has about 470 thousand parameters and was trained on 429 samples (2612.36004).

### How they are evaluated
- Papers mostly use LPIPS and FID, gaze angle error, lid contact and landmark error. Explicit 3D eyeball rotation beat implicit methods on image quality and gaze accuracy (2508.06136).
- One perception study of computer-generated faces found shape drives perceived realism, material is the key factor for appeal, and realism predicts appeal poorly ([Zell et al. 2015](https://ls7-gv.cs.tu-dortmund.de/publications/2015-stylize.page/), abstract only).
- **Gap:** I found no paper that scores cartoon eye appeal or eye reuse across a set of assets.

### Decisions to test this week (our inference)
- **D6.** Make the eye a separate object: sclera, corneal bulge, iris disc set behind it with real relief, pupil, limbal ring, upper and lower lid.
- **D7.** Keep the scleral sphere fixed within a character and fit lids by contact. Use the human numbers above only for realistic heads. Stylised eyes need their own wider ranges.
- **D8.** Seed iris pattern, colours, pupil shape, limbal width, lid curve, lid thickness, lash or brow form, and spacing. Keep left and right related but allow small differences.
- **D9.** Export two versions. Web and AR get a clear cornea where supported, with a baked highlight as fallback. Print gets one closed solid with raised or engraved iris and pupil, because refraction does not print.
- **D10.** Gate on lid gap, lid penetration, pupil visibility at phone size and gaze convergence. Then run a blind pairwise appeal test.

## 3. Uniqueness

### What is known

**Measured**
- **Finding copies.** Near-duplicate retrieval accuracy on 133 shapes in four ShapeNet classes: Light Field Distance 78.4, Uni3D 74.8, ULIP-2 66.2, Chamfer 46.8, DINOv2 20.1 (2512.23628).
- **Testing for copying.** The same paper compares nearest-training-neighbour distances of generated and held-out shapes. Below zero suggests memorising: LAS-Diffusion chairs scored -7.02, TRELLIS xlarge -2.19. The authors still judge recent large models to generalise reasonably.
- A score above zero can also mean poor shapes, so always pair it with a quality measure (2512.23628).
- **What raises copying.** It peaks at moderate guidance (w = 3 in their runs) and rises with finer conditioning. Longer latent sets and rotation augmentation reduce it (2512.23628).
- **Mode collapse.** Score distillation pushes each view to the most likely answer (2401.00909). A different loss gives more varied text-to-3D results (2506.13594).
- **Guidance.** Classifier-free guidance trades diversity for quality (2207.12598). Applying it only in the middle of sampling improved FID from 1.81 to 1.40 (2404.07724). CADS adds fading noise to the condition and restores diversity at high guidance (2310.17347).
- **Making a batch differ.** Particle guidance pushes samples apart (2310.13102). Changing the starting noise also works (2510.03813), as does spreading flow paths (2510.09060).
- **Prompts.** More complex prompts lower diversity for a fixed prompt. Expanding prompts with a language model gave the best diversity and aesthetics in that study (2510.19557).
- **Set metrics.** Density and coverage are more reliable than precision and recall (2002.09797). Vendi Score needs no reference set (2210.02410). Vendi Novelty Score shows how much one sample adds to a set (2602.10062).
- **Search.** MAP-Elites keeps the best item in each cell of a feature grid (1504.04909). WANDER applies novelty search to prompts (2511.00686).

**Gap:** no paper I opened measures reuse at eye, hand or detail level. Most diversity methods above were tested on images, not 3D.

### Our inference
- Whole-asset scores can look diverse while every asset carries the same eyes. Score each part type separately.
- Light Field Distance uses outlines. Most eyeballs have a round outline, so it will call different eyes the same. Use it for hands, feet, horns and ears. For eyes, compare the parameter list, a front crop of the iris and the lid curve.
- If a part has K visibly different designs and we ship n assets, expect about n(n-1)/(2K) repeated pairs under even random choice. At 1,000 assets and K of one million, that is about 0.5 pairs. Randomness alone cannot promise none, so a registry check is required.
- We can promise "no match above a tested threshold in our registry". We cannot promise "never seen anywhere".

### Decisions to test this week (our inference)
- **D11.** Save for every shipped part: seed, parameters, mesh hash, standard renders, shape descriptor and asset id.
- **D12.** Gate in order: exact hash, parameter distance, then shape or image distance. On a hit, resample only that part, at most three times, then decline or flag.
- **D13.** Set thresholds from known pairs: same part rotated, scaled, recoloured or slightly smoothed (must match) against different seeds people call different (must pass).
- **D14.** Keep a grid archive per part, for example finger length by thickness, or iris contrast by lid openness. Sample empty cells first.
- **D15.** Report coverage and Vendi per part type along with a quality pass rate. Never report diversity alone.

## 4. Speed and routing

### Reported times

| System | Time | Hardware | What the clock covers |
|---|---|---|---|
| FLiTo one step | 67.5 ms / 92.2 ms / 2.4 s | B200 / H100 / MacBook Pro M5 Max | Image to 3D latents only (2612.29504) |
| FLiTo demo | about 3.2 s, plus about 6 s for an SDF mesh | M5 Max | Image to Gaussians, then mesh (repo README) |
| TripoSR | under 0.5 s | Not in abstract | Image to mesh (2403.02151) |
| SF3D | 0.5 s | H100 | Image to textured mesh. xatlas UV alone can take up to 30 s (2408.00653) |
| FlashVDM | within 1 s | RTX 4090 | Shape only (repo README, 2503.16302) |
| TRELLIS.2 | about 3, 17, 60 s at 512, 1024, 1536 | H100 | Model's own report (2512.14692) |
| TRELLIS.2 | 69.9 s median | H200 | Image to textured mesh, timed by another team (2612.08203) |
| Hunyuan3D 2.1 | 33.0 s median | H200 | Same test |
| TripoSG with MV-Adapter | 92.5 s median | H200 | Same test |
| Step1X-3D | 109.7 s median | H200 | Same test |
| AtlasField | 21.7 s median | H200 | Same test, its own model |
| Spe3DUp | 576.6 s down to 74.5 s | L20 | End to end, before and after distillation (2611.34141) |
| Meshy 7.1, Meshy 6 | 40 s, 80 s median | Not stated | Image to mesh, no texture ([vendor docs](https://docs.meshy.ai/llms-full.txt)) |
| Meshy T3, T2.5, T2 | 10 s, 15 s, 3 s | Not stated | Low-poly mesh, no texture (vendor docs) |
| Meshy texture at 2K | 30 to 35 s | Not stated | Texture only (vendor docs) |
| Meshy 6, Tripo v3.1, Rodin Gen-2.5 | 195, 99, 190 s median | Public APIs | Image request to file download ([HackerNoon, April to May 2026](https://hackernoon.com/how-i-stress-tested-3-ai-3d-generators-on-the-same-inputs-what-the-numbers-actually-show)) |

The last row was written by a Meshy employee and gives no clear sample size. Treat it as weak evidence. These rows cover different work, so they are not a ranking.

### How papers route

**Measured, all outside 3D generation unless noted**
- Predict quality first, then choose: CATImage routes among nine image models and beats any single one on average quality (2506.14753). RouteT2I does this between edge and cloud (2411.13787).
- Try the cheap model first and escalate if a checker rejects: DiffServe reports up to 24% better quality and 19 to 70% fewer missed deadlines (2411.15381).
- Do both: HADIS skips the cheap model for requests predicted to be hard, because rejected drafts are wasted work. It reports up to 35% better quality, and that two-model chains match deeper ones (2509.00642).
- Averages can mislead. Per-request cost, marginal cost and total cost are different goals (2612.07500).
- In 3D, Gate3DGen sends clean pictures straight through and cleans up degraded ones in 2.3 s on average. Mesh distance fell 61.5% against the degraded input (2610.31649).

### Decisions to test this week (our inference)
- **D16.** Log a time for every stage: prompt, picture, first preview, mesh, texture, parts, checks, repair, export. Report median and slowest 10%, and count declines and retries.
- **D17.** Start with rules: hard-surface or measured objects to code or CAD, characters to body plus separate hands and eyes, organic props to a mesh generator, photos through a cleanliness check first.
- **D18.** Use two tiers only, draft and final. Skip the draft for classes that usually fail it.
- **D19.** Learn a router only after about 200 logged and graded requests. That number is a working guess, not from a paper.
- **D20.** TripoSR (MIT) is a product-safe draft candidate to try on the Mac. FLiTo weights are research-only, so it can be a private speed reference but must not enter the product.

## Evidence against verify, repair, select or decline

1. **Longer loops did not repair.** MoMoBench looked at 4,545 deliveries from 15 models: 70.7% failed defect checks. Among the top-scoring models, runs under 150 messages had 51.9% defects and runs of 300 to 499 messages had 70.3% (2612.43194). This is correlation; hard tasks may cause long runs.
2. **Both kinds of checker are weak alone.** With vision-only judging, 21.3% of severe defects still scored above 0.70 (2612.43194). In another study, mesh validity statistics agreed with a vision judge on only 0.62 of pairs, and a render-CLIP score on 0.48, which is chance (2606.18451). So passing mesh checks does not mean a model looks good.
3. **Picking the top score can backfire.** Best-of-N against an imperfect score first helps, then hurts true quality (2210.10760, 2506.19248).
4. **Candidates share the same mistakes.** Parallel sampling works on simple prompts and levels off on complex ones. Repair can break parts that were already right (2612.11710).
5. **Self-review without outside evidence is weak.** Language models did not reliably correct their own reasoning without external feedback (2310.01798).
6. **The checker costs time.** By wall clock, plain best-of-N matched or beat guided search (2607.04461).

**What survives (our inference):** the loop is worth keeping if fixed checks only reject and never rank, the critic is separate from the builder, repairs are local, and it stops early. QuadLoom supports this: an agent with an independent critic and fixed checks beat seven baselines (2612.09587).

### Where papers disagree
- **Do more rounds help?** 3DCodeBench says multi-turn refinement improves results overall (2606.01057). MoMoBench finds longer runs are worse (2612.43194).
- **Search or just sample?** Flash-BoN favours cheap drafts and best-of-N (2607.04461). Keystone says judging early previews beats best-of-8 at under half the generator compute (2611.25530).
- **Does high guidance cause copying?** Image work links high guidance to low diversity (2310.17347). The 3D study finds memorising peaks at moderate guidance and then falls (2512.23628). Low diversity and copying are different faults, so test both.
- **Are vision judges good enough?** GPTEval3D reports strong alignment with people (2401.04092). The 2026 protocol recommends two judge families that agree on 0.83 of pairs, but it did not check them against people, and about 26% of raw verdicts flipped with viewing order (2606.18451). MoMoBench shows vision-only judging misses severe defects (2612.43194).
- **How fast is TRELLIS.2?** See the two rows above. The likely cause is that they time different stages, which is our inference.

## Ranked experiments

Shared rules: use assets already on disk first. No paid calls. Fix the test set and pass line before running. Keep the final human graders and final judge out of tuning. Sample sizes and pass lines below are our choices, not from papers.

**1. Hand and foot defect probe**
- Test: the D2 probe on 60 existing hands and feet, each labelled good or bad by two people.
- Metric: recall on bad parts at no more than 10% false alarms.
- Baseline: the current whole-asset checks, and a vision judge shown in both orders.
- Guardrail: stylised hands with three or four fingers must not fail just for finger count.
- Stop: if recall is under 70% after two threshold revisions, use human review for hands.

**2. Separate parametric hands against generator hands**
- Test: 20 characters, same body, hands swapped at the wrist.
- Metric: probe pass rate and blind pairwise preference.
- Baseline: the hands the generator made.
- Guardrail: no open edges at the wrist, style match not worse, added time under 30 s.
- Stop: if preference is under 60% after 20 pairs, or over 20% of wrists need hand repair.

**3. Seeded two-sphere eyes against current eyes**
- Test: 20 heads, same lighting and camera, at phone size and close up.
- Metric: blind pairwise appeal, plus lid gap and penetration.
- Baseline: the current eyes.
- Guardrail: GLB opens on phone, print version stays one closed solid, file growth under 1 MB.
- Stop: if appeal is not above 60% after two design rounds.

**4. Part-level duplicate gate**
- Test: 100 altered copies and 100 different pairs, for eyes and hands separately.
- Metric: duplicate recall at 5% false rejects, then the repeat rate across 200 new parts.
- Baseline: seed only, with no registry.
- Guardrail: part quality pass rate falls by no more than 2 points, check time under 2 s per part.
- Stop: if recall is under 90%, change the descriptor once. If it still fails, limit the claim to exact and parameter matches.

**5. One repair, best-of-N or a long loop**
- Test: 30 prompts under the same wall-clock limit for each method.
- Metric: share of accepted assets that blind human graders also accept.
- Baseline: one shot, no repair.
- Guardrail: count any part that was good before repair and bad after. Keep it under 5%.
- Stop: drop any method that is not at least 10 points above one shot, or whose second round adds under 3 points.

**6. Stage timing and a rule-based router**
- Test: replay 50 mixed requests through D17 rules, using local builders and saved outputs.
- Metric: median and slowest 10% time to a checked file, and accepted assets per hour.
- Baseline: one fixed pipeline for everything.
- Guardrail: human acceptance not lower in any asset class, and declines reported.
- Stop: if the router saves under 15% time or any class drops over 5 points, keep the fixed pipeline.

**7. Skin weight refinement on the Mac**
- Test: the MIT PIS code on 10 rigged characters with the D5 bend test.
- Metric: area distortion and inverted triangles at finger, elbow, knee and wrist.
- Baseline: the unrefined automatic weights.
- Guardrail: rest pose unchanged, no new inverted triangles, under 5 minutes per model.
- Stop: if it will not run on CPU or Metal within half a day, or under 7 of 10 models improve.

**8. Clean the picture before lifting**
- Test: 20 character pictures, original against A-pose with open hands and a hand-region fix.
- Metric: hand probe pass rate after lifting to 3D.
- Baseline: the original picture with the same generator and seed.
- Guardrail: character identity and costume judged unchanged in at least 90%.
- Stop: if pass rate rises by under 15 points. Needs a local generator, so run it last.

## Paper table

113 papers opened on arXiv: 83 from 2025 or 2026, 14 already on your read list and 99 new. I read the abstract of every one and also pulled the full text of 48 and searched it for the numbers used here. Year is the first arXiv version. "unknown" means I did not verify a release or licence; it does not mean closed. A repo licence does not always cover weights or data.

Topic: H hands, parts, topology and rigging. E eyes and faces. S uniqueness and sampling. R speed and routing. L loops, judges and rewards. O other.

| arXiv | Title | Year | Topic | Finding | Code, weights, licence |
|---|---|---|---|---|---|
| [2612.49085](https://arxiv.org/abs/2612.49085) | A Unified 3D Generation Model for the Agent Era | 2026 | H | TRELLIS.3: one model for shape, parts, completion and edits | Code MIT; weights not released when checked |
| [2612.44617](https://arxiv.org/abs/2612.44617) | Parts by Boundaries: Native Part-Aware 3D Generation with Seg-Voxel Representation | 2026 | H | Predicts part boundaries inside the generator | unknown |
| [2612.43194](https://arxiv.org/abs/2612.43194) | MoMoBench: Benchmarking Agentic 3D Modeling and Motion | 2026 | L | 70.7% of agent-made 3D deliveries fail defect checks | unknown |
| [2612.36843](https://arxiv.org/abs/2612.36843) | Taming TRELLIS.2: Topology-Aware Online Post-Training for 3D Mesh Generation | 2026 | H | Topology training makes TRELLIS.2 meshes cleaner for slicing | Code released; licence unknown |
| [2612.36004](https://arxiv.org/abs/2612.36004) | Iris Texture Inpainting and Synthesis for the Design of 3D-printed Artificial Eyes | 2026 | E | Small networks generate iris colour and relief for printed eyes | unknown |
| [2612.35089](https://arxiv.org/abs/2612.35089) | PhysCAD: physics-grounded text-to-CAD benchmarking and preference optimization | 2026 | O | Simulation used as both test and training signal for CAD | unknown |
| [2612.32727](https://arxiv.org/abs/2612.32727) | Retire3D -- Where Resolution Lives: Local Scale Completion for Coarse-to-Fine 3D Generation | 2026 | H | Adds fine resolution only where shape is complex | unknown |
| [2612.29504](https://arxiv.org/abs/2612.29504) | FLiTo: Fast High-Fidelity 3D Generation via Image Supervision | 2026 | R | One-step image to 3D latents, 2.4 s on M5 Max | Released; weights research-only |
| [2612.24195](https://arxiv.org/abs/2612.24195) | UniBody: One Decoder Is Enough for Label-Free Acceleration of SAM 3D Body | 2026 | H | One decoder for body and hands, 1.8x faster than Fast SAM 3D Body | unknown |
| [2612.14255](https://arxiv.org/abs/2612.14255) | LCQRemesh: Loop-Constrained Quad Remeshing for Animation | 2026 | H | Recovers 36.0% of artist edge loops, 10 points above best baseline | unknown |
| [2612.12430](https://arxiv.org/abs/2612.12430) | Hybrid3D-RL: Hybrid-Space Reinforcement Learning for High-Fidelity 3D Generation | 2026 | L | Rendered-image rewards cannot fully describe geometry | unknown |
| [2612.11710](https://arxiv.org/abs/2612.11710) | How Should We Scale Visual Generation at Test Time? Depth, Breadth, and Hybrid Strategies | 2026 | L | Repair is limited by checker and editor; parallel sampling levels off | unknown |
| [2612.10443](https://arxiv.org/abs/2612.10443) | PIS: Pose-Interpolation Smoothness for Skinning Weight Refinement | 2026 | H | Training-free skin weight refinement; 93.9% improve on all four measures | Repo MIT |
| [2612.09587](https://arxiv.org/abs/2612.09587) | QuadLoom: Agentic Edge-Flow Planning and Construction for Quad Mesh Retopology | 2026 | H | Agent plus independent critic and fixed checks beats seven retopology baselines | unknown |
| [2612.08203](https://arxiv.org/abs/2612.08203) | AtlasField: Learning Textured 3D Assets as Continuous Atlases | 2026 | H | Separates touching surfaces; fastest in its own test at 21.7 s | unknown |
| [2612.07500](https://arxiv.org/abs/2612.07500) | Three Types of Cost-Aware LLM Routing | 2026 | R | Marginal, individual and total cost lead to different routing goals | unknown |
| [2612.06105](https://arxiv.org/abs/2612.06105) | DuetCrafter: Agentic Hybrid 3D Modeling with Geometric Tools for High-Fidelity Mesh Generation | 2026 | H | Agent builds parts separately, then aligns and repairs joins | Code released; licence unknown |
| [2611.34319](https://arxiv.org/abs/2611.34319) | PostMesh: Self-Rewarded Preference Post-Training for Flow-Based Artist Mesh Generation | 2026 | H | Self-rewarded training for artist-style meshes | unknown |
| [2611.34141](https://arxiv.org/abs/2611.34141) | Spe3DUp: Faithful Trajectory Distillation for Fast Image-to-3D Generation | 2026 | R | End-to-end image to 3D, 576.6 s down to 74.5 s on an L20 | unknown |
| [2611.30472](https://arxiv.org/abs/2611.30472) | Target-Part Preference Optimization for Part-Aware 3D Generation | 2026 | H | Preference training for parts; gains vary across datasets | unknown |
| [2611.25530](https://arxiv.org/abs/2611.25530) | Keystone: Judging Previews at Key Steps for Test-Time Search in Diffusion Models | 2026 | L | Judging early previews beats best-of-8 at under half the compute | unknown |
| [2611.09195](https://arxiv.org/abs/2611.09195) | InstantHMR : Real-Time Human Mesh Recovery on Your Phone | 2026 | H | MHR-based body recovery in 5.5 ms on a phone chip | Code and models released; licence unknown |
| [2611.03775](https://arxiv.org/abs/2611.03775) | FlowRig: Unified Skeleton Generation for 3D and 4D Meshes via Flow Matching | 2026 | H | Skeleton generation with uncertainty for choosing candidates | unknown |
| [2610.31649](https://arxiv.org/abs/2610.31649) | Gate3DGen: A Pre-processing Model that Selectively Purifies Real-World Images for 3D Generation | 2026 | R | Cleans only degraded pictures; mesh distance down 61.5% | Code offered on project page; not checked |
| [2610.25918](https://arxiv.org/abs/2610.25918) | LEAP: Accelerating ODE-based Diffusion Sampling with Optimal Linear Leaps | 2026 | R | Training-free faster sampling, shown on TRELLIS.2 | Code released; licence unknown |
| [2610.17882](https://arxiv.org/abs/2610.17882) | Diagnose-to-Generate: Eliminating Structural Distortions in Flow Models via Patch-Level Grounded Alignment | 2026 | H | Region-level diagnosis fixes malformed hands and limbs in images | unknown |
| [2610.15724](https://arxiv.org/abs/2610.15724) | Uncovering the Generative Landscape of Diffusion Models: A Spectral-Guided Quality-Diversity Diffusion Framework | 2026 | S | Quality-diversity search over diffusion outputs | unknown |
| [2610.15321](https://arxiv.org/abs/2610.15321) | Channel Match: Calibrating Shape Latents for Few-Step 3D Generation | 2026 | R | 2-step TRELLIS.2, 4.5x faster geometry sampling | unknown |
| [2610.14113](https://arxiv.org/abs/2610.14113) | MeshRepair: Autoregressive Topology Repair for Generated Artisan Meshes | 2026 | H | Repairs local mesh topology and leaves other faces alone | unknown |
| [2610.11685](https://arxiv.org/abs/2610.11685) | HI3D 3.0 (Twinkle3D): Object-specific 3D Asset Generation with High Resolution | 2026 | R | High-resolution assets; recovers 82.1% of inscribed characters | unknown |
| [2610.02201](https://arxiv.org/abs/2610.02201) | SILSA: Sliding-Window Slice Latents for Topology-Preserving High-Resolution 3D Generation | 2026 | H | Slice tokens keep thin structures: Betti error down 9.2% | unknown |
| [2609.37139](https://arxiv.org/abs/2609.37139) | TaoFlowForge: Progressive Native Mesh Generation via Cascaded Flow Matching | 2026 | H | Staged native mesh generation | Code and weights promised; not verified |
| [2609.31215](https://arxiv.org/abs/2609.31215) | DIAL: Position-Debiased LLM Judges with Adaptive Human Preference Calibration | 2026 | L | Removes position bias from judges using few human labels | unknown |
| [2608.16721](https://arxiv.org/abs/2608.16721) | GenRouter: Unified Workflow Routing for Agentic Image Generation | 2026 | R | Workflow routing: over 95% lower cost, 65% lower latency than heavy fixed pipelines | Code found; no licence found |
| [2608.14783](https://arxiv.org/abs/2608.14783) | MegaParts: Scaling Part-Aware 3D Object Generation to 300 Parts via Token-Efficient Autoregressive Modeling | 2026 | H | Up to 300 parts per object | unknown |
| [2608.02711](https://arxiv.org/abs/2608.02711) | Hunyuan3D-Buffalo 1.0: A Unified Multimodal Model for Scalable 3D Generation, Understanding, and Editing | 2026 | R | One model for 3D generation, understanding and editing | unknown |
| [2607.23687](https://arxiv.org/abs/2607.23687) | GNM Head: A Generative aNthropometric Model of the human head | 2026 | E | Head model with two-sphere eyes, teeth and tongue | Released; Apache 2.0 |
| [2607.04461](https://arxiv.org/abs/2607.04461) | Flash-BoN: Instant Drafts for Inference-Time Scaling in Diffusion Models | 2026 | L | Cheap drafts with best-of-N match or beat guided search by wall clock | unknown |
| [2606.18451](https://arxiv.org/abs/2606.18451) | A Cross-Model VLM-Judge Protocol for Single-Image 3D Mesh Quality (and Why Cheap Proxies Fall Short) | 2026 | L | Mesh statistics agree with a two-family vision judge on only 0.62 of pairs; no human check | unknown |
| [2606.01057](https://arxiv.org/abs/2606.01057) | 3DCodeBench: Benchmarking Agentic Procedural 3D Modeling Via Code | 2026 | L | Multi-turn refinement improves code-based 3D overall | unknown |
| [2605.21121](https://arxiv.org/abs/2605.21121) | ROAR-3D: Routing Arbitrary Views for High-Fidelity 3D Generation | 2026 | R | Accepts 1 to 12 or more views; more views improve results | unknown |
| [2604.26509](https://arxiv.org/abs/2604.26509) | 3D Generation for Embodied AI and Robotic Simulation: A Survey | 2026 | O | Survey: geometric quality and physical validity are not the same | Not applicable |
| [2604.04425](https://arxiv.org/abs/2604.04425) | HandDreamer: Zero-Shot Text to 3D Hand Model Generation using Corrective Hand Shape Guidance | 2026 | H | Hand prior plus shape correction fixes text-to-3D hands | unknown |
| [2603.15603](https://arxiv.org/abs/2603.15603) | Fast SAM 3D Body: Accelerating SAM 3D Body for Real-Time Full-Body Human Mesh Recovery | 2026 | H | Up to 10.9x faster SAM 3D Body | unknown |
| [2602.17033](https://arxiv.org/abs/2602.17033) | PartRAG: Retrieval-Augmented Part-Level 3D Generation and Editing | 2026 | H | Retrieves from 1,236 part assets; F-score 0.7472 to 0.844 | Code released; licence unknown |
| [2602.15989](https://arxiv.org/abs/2602.15989) | SAM 3D Body: Robust Full-Body Human Mesh Recovery | 2026 | H | Human mesh recovery with a separate hand decoder | Released; custom SAM License. MHR rig is Apache 2.0 |
| [2602.10062](https://arxiv.org/abs/2602.10062) | Vendi Novelty Scores for Out-of-Distribution Detection | 2026 | S | Scores how much one sample adds to a set's diversity | unknown |
| [2512.23628](https://arxiv.org/abs/2512.23628) | Memorization in 3D Shape Generation: An Empirical Study | 2025 | S | Light Field Distance finds 3D near duplicates best; memorising peaks at moderate guidance | Code released; licence unknown |
| [2512.21185](https://arxiv.org/abs/2512.21185) | UltraShape 1.0: High-Fidelity 3D Shape Generation via Scalable Geometric Refinement | 2025 | H | Coarse shape, then local voxel-anchored refinement | Released; Tencent community licence, excludes EU, UK, South Korea |
| [2512.14692](https://arxiv.org/abs/2512.14692) | Native and Compact Structured Latents for 3D Generation | 2025 | R | TRELLIS.2: about 3, 17 and 60 s on H100 by resolution | Code and weights MIT; 24 GB NVIDIA card |
| [2512.10949](https://arxiv.org/abs/2512.10949) | Are We Ready for RL in Text-to-3D Generation? A Progressive Investigation | 2025 | L | RL for text-to-3D needs rewards aligned with human preference | Code released; licence unknown |
| [2512.03052](https://arxiv.org/abs/2512.03052) | LATTICE: Democratize High-Fidelity 3D Generation at Scale | 2025 | H | Coarse voxel anchors, then detail generation | unknown |
| [2511.18601](https://arxiv.org/abs/2511.18601) | RigAnyFace: Scaling Neural Facial Mesh Auto-Rigging with Unlabeled Data | 2025 | E | Expression rigging that handles separate eyeballs and non-human heads | unknown |
| [2511.16624](https://arxiv.org/abs/2511.16624) | SAM 3D: 3Dfy Anything in Images | 2025 | R | Photo to 3D, 25 steps distilled to 4; 5 to 1 human preference | Released; custom SAM License |
| [2511.00686](https://arxiv.org/abs/2511.00686) | Evolve to Inspire: Novelty Search for Diverse Image Generation | 2025 | S | Novelty search over prompts with language model mutation | unknown |
| [2510.19557](https://arxiv.org/abs/2510.19557) | The Intricate Dance of Prompt Complexity, Quality, Diversity, and Consistency in T2I Models | 2025 | S | Complex prompts lower conditional diversity; prompt expansion helps | unknown |
| [2510.09060](https://arxiv.org/abs/2510.09060) | Letting Trajectories Spread: Quality-Preserving Control for Diverse Flow Matching | 2025 | S | Spreads flow paths while protecting quality | unknown |
| [2510.03813](https://arxiv.org/abs/2510.03813) | Diverse Text-to-Image Generation via Contrastive Noise Optimization | 2025 | S | Optimising the starting noise of a batch raises diversity | unknown |
| [2509.12815](https://arxiv.org/abs/2509.12815) | Hunyuan3D Studio: End-to-End AI Pipeline for Game-Ready 3D Asset Generation | 2025 | R | Full game asset pipeline from concept to rigged model | unknown |
| [2509.00642](https://arxiv.org/abs/2509.00642) | HADIS: A Hybrid Architecture for Query-Aware Diffusion Model Serving | 2025 | R | Router before plus checker after: up to 35% better quality | unknown |
| [2508.10898](https://arxiv.org/abs/2508.10898) | Puppeteer: Rig and Animate Your 3D Models | 2025 | H | Rigs and animates varied 3D models | Repo Apache 2.0 |
| [2508.06136](https://arxiv.org/abs/2508.06136) | Roll Your Eyes: Gaze Redirection via Explicit 3D Eyeball Rotation | 2025 | E | Explicit eyeball rotation improves gaze accuracy and image quality | unknown |
| [2508.05609](https://arxiv.org/abs/2508.05609) | Hi3DEval: Advancing 3D Generation Evaluation with Hierarchical Validity | 2025 | L | Object, part and material level 3D evaluation | unknown |
| [2507.17745](https://arxiv.org/abs/2507.17745) | Ultra3D: Efficient and High-Fidelity 3D Generation with Part Attention | 2025 | H | Part attention, up to 6.7x faster latent generation | unknown |
| [2507.06165](https://arxiv.org/abs/2507.06165) | OmniPart: Part-Aware 3D Generation with Semantic Decoupling and Structural Cohesion | 2025 | H | Part-aware generation with planned part layout | Repo MIT |
| [2506.19248](https://arxiv.org/abs/2506.19248) | Inference-Time Reward Hacking in Large Language Models | 2025 | L | Best-of-N at inference can also hack the reward | unknown |
| [2506.18787](https://arxiv.org/abs/2506.18787) | 3D Arena: An Open Platform for Generative 3D Evaluation | 2025 | L | 123,243 votes across 19 models; textured models gain 144.1 Elo | unknown |
| [2506.16504](https://arxiv.org/abs/2506.16504) | Hunyuan3D 2.5: Towards High-Fidelity 3D Assets Generation with Ultimate Details | 2025 | R | 10-billion-parameter shape model with finer detail | unknown |
| [2506.15442](https://arxiv.org/abs/2506.15442) | Hunyuan3D 2.1: From Images to High-Fidelity 3D Assets with Production-Ready PBR Material | 2025 | R | Open image to 3D with PBR textures | Released; community licence excludes EU, UK, South Korea |
| [2506.14753](https://arxiv.org/abs/2506.14753) | Cost-Aware Routing for Efficient Text-To-Image Generation | 2025 | R | Routing among nine image models beats any single model on average quality | Code released; no licence found |
| [2506.13594](https://arxiv.org/abs/2506.13594) | Dive3D: Diverse Distillation-based Text-to-3D Generation via Score Implicit Matching | 2025 | S | Replacing the KL-style loss gives more varied text-to-3D | unknown |
| [2506.12680](https://arxiv.org/abs/2506.12680) | 3D Hand Mesh-Guided AI-Generated Malformed Hand Refinement with Hand Pose Transformation via Diffusion Model | 2025 | H | Hand repair guided by a 3D hand mesh, with a second check | unknown |
| [2506.11430](https://arxiv.org/abs/2506.11430) | Auto-Connect: Connectivity-Preserving RigFormer with Direct Preference Optimization | 2025 | H | Skeleton generation that rewards correct connectivity | unknown |
| [2506.05573](https://arxiv.org/abs/2506.05573) | PartCrafter: Structured 3D Mesh Generation via Compositional Latent Diffusion Transformers | 2025 | H | Generates several part meshes together from one image | Repo MIT |
| [2505.07747](https://arxiv.org/abs/2505.07747) | Step1X-3D: Towards High-Fidelity and Controllable Generation of Textured 3D Assets | 2025 | R | Two-stage textured 3D generator with sharp-edge sampling | Models and training code released; licence unknown |
| [2505.05022](https://arxiv.org/abs/2505.05022) | SOAP: Style-Omniscient Animatable Portraits | 2025 | E | Animatable stylised heads with eyeballs and teeth | Research-purpose code; no licence file |
| [2504.12451](https://arxiv.org/abs/2504.12451) | One Model to Rig Them All: Diverse Skeleton Rigging with UniRig | 2025 | H | One rigging model for many skeletons; sparse finger bones need special sampling | Repo MIT; only one checkpoint released when checked |
| [2503.21745](https://arxiv.org/abs/2503.21745) | 3DGen-Bench: Comprehensive Benchmark Suite for 3D Generative Models | 2025 | L | Human preference benchmark for 3D generators | Code released; licence unknown |
| [2503.16302](https://arxiv.org/abs/2503.16302) | Unleashing Vecset Diffusion Model for Fast Shape Generation | 2025 | R | 5-step shape generation, 32x faster generation overall | Repo exists; licence unknown |
| [2502.09615](https://arxiv.org/abs/2502.09615) | RigAnything: Template-Free Autoregressive Rigging for Diverse 3D Assets | 2025 | H | Template-free rigging in a few seconds | unknown |
| [2502.06608](https://arxiv.org/abs/2502.06608) | TripoSG: High-Fidelity 3D Shape Synthesis using Large-Scale Rectified Flow Models | 2025 | R | Large rectified-flow image to 3D shape model | Repo MIT; weights licence unknown |
| [2501.09921](https://arxiv.org/abs/2501.09921) | TalkingEyes: Pluralistic Speech-Driven 3D Eye Gaze Animation | 2025 | E | Varied 3D gaze from speech, modelled separately from head motion | unknown |
| [2501.09732](https://arxiv.org/abs/2501.09732) | Inference-Time Scaling for Diffusion Models beyond Scaling Denoising Steps | 2025 | L | Searching over noise improves image quality beyond more denoising steps | unknown |
| [2412.17808](https://arxiv.org/abs/2412.17808) | Dora: Sampling and Benchmarking for 3D Shape Variational Auto-Encoders | 2024 | H | Sampling sharp edges keeps detail that uniform sampling loses | Repo exists; licence unknown |
| [2412.02690](https://arxiv.org/abs/2412.02690) | FoundHand: Large-Scale Domain-Specific Learning for Controllable Hand Image Generation | 2024 | H | Controllable hand images trained on 10 million hand pictures | unknown |
| [2412.02317](https://arxiv.org/abs/2412.02317) | HumanRig: Learning Automatic Rigging for Humanoid Character in a Large Scale Dataset | 2024 | H | 11,434 T-posed humanoid meshes for rigging | Repo MIT; data terms unknown |
| [2411.18197](https://arxiv.org/abs/2411.18197) | Make-It-Animatable: An Efficient Framework for Authoring Animation-Ready 3D Characters | 2024 | H | Rigs a humanoid in under 1 s; dense hand sampling helps fingers | Repo MIT |
| [2411.16820](https://arxiv.org/abs/2411.16820) | DetailGen3D: Generative 3D Geometry Enhancement via Data-Dependent Flow | 2024 | H | Adds geometric detail to coarse generated shapes | unknown |
| [2411.15381](https://arxiv.org/abs/2411.15381) | DiffServe: Efficiently Serving Text-to-Image Diffusion Models with Query-Aware Model Scaling | 2024 | R | Cheap-then-strong image cascade: up to 24% better quality | unknown |
| [2411.13787](https://arxiv.org/abs/2411.13787) | Adaptive Routing of Text-to-Image Generation Requests Between Large Cloud Model and Light-Weight Edge Model | 2024 | R | Routes image requests between edge and cloud by predicted quality | unknown |
| [2410.01360](https://arxiv.org/abs/2410.01360) | High-quality Animatable Eyelid Shapes from Lightweight Captures | 2024 | E | Eyelid shape and animation from phone video, using eyeball position | Code released; licence unknown |
| [2408.00653](https://arxiv.org/abs/2408.00653) | SF3D: Stable Fast 3D Mesh Reconstruction with UV-unwrapping and Illumination Disentanglement | 2024 | R | Textured mesh in 0.5 s on H100, with fast UV unwrapping | Code and weights released; custom Stability terms, details unverified |
| [2406.18665](https://arxiv.org/abs/2406.18665) | RouteLLM: Learning to Route LLMs with Preference Data | 2024 | R | Learned routing between language models cuts cost over 2x in some cases | unknown |
| [2404.07724](https://arxiv.org/abs/2404.07724) | Applying Guidance in a Limited Interval Improves Sample and Distribution Quality in Diffusion Models | 2024 | S | Guidance only in the middle of sampling: FID 1.81 to 1.40 | unknown |
| [2403.02151](https://arxiv.org/abs/2403.02151) | TripoSR: Fast 3D Object Reconstruction from a Single Image | 2024 | R | Single image to mesh in under 0.5 s | Code and weights MIT |
| [2401.04092](https://arxiv.org/abs/2401.04092) | GPT-4V(ision) is a Human-Aligned Evaluator for Text-to-3D Generation | 2024 | L | GPT-4V pairwise judging aligns strongly with human preference | Code released; licence unknown |
| [2401.00909](https://arxiv.org/abs/2401.00909) | Taming Mode Collapse in Score Distillation for Text-to-3D Generation | 2023 | S | Explains mode collapse in score distillation and adds an entropy term | unknown |
| [2311.17957](https://arxiv.org/abs/2311.17957) | HandRefiner: Refining Malformed Hands in Generated Images by Diffusion-based Conditional Inpainting | 2023 | H | Repaints only malformed hands, guided by a fitted hand mesh | Code MIT; weights licence unknown |
| [2310.17347](https://arxiv.org/abs/2310.17347) | CADS: Unleashing the Diversity of Diffusion Models through Condition-Annealed Sampling | 2023 | S | Fading noise on the condition restores diversity at high guidance | unknown |
| [2310.13102](https://arxiv.org/abs/2310.13102) | Particle Guidance: non-I.I.D. Diverse Sampling with Diffusion Models | 2023 | S | Joint sampling that pushes samples apart raises diversity | unknown |
| [2310.01798](https://arxiv.org/abs/2310.01798) | Large Language Models Cannot Self-Correct Reasoning Yet | 2023 | L | Language models do not reliably self-correct reasoning without outside feedback | unknown |
| [2307.01468](https://arxiv.org/abs/2307.01468) | Generating Animatable 3D Cartoon Faces from Single Portraits | 2023 | E | Animatable 3D cartoon faces from one portrait | unknown |
| [2305.05176](https://arxiv.org/abs/2305.05176) | FrugalGPT: How to Use Large Language Models While Reducing Cost and Improving Performance | 2023 | R | Language model cascades cut cost by up to 98% at matched quality | unknown |
| [2210.10760](https://arxiv.org/abs/2210.10760) | Scaling Laws for Reward Model Overoptimization | 2022 | L | Optimising an imperfect reward first helps, then hurts true quality | unknown |
| [2210.02410](https://arxiv.org/abs/2210.02410) | The Vendi Score: A Diversity Evaluation Metric for Machine Learning | 2022 | S | Diversity score from a similarity matrix, no reference set needed | Code MIT |
| [2207.14425](https://arxiv.org/abs/2207.14425) | 3D Cartoon Face Generation with Controllable Expressions from a Single GAN Image | 2022 | E | 3D cartoon faces with controllable expression from one image | Code released; licence unknown |
| [2207.12598](https://arxiv.org/abs/2207.12598) | Classifier-Free Diffusion Guidance | 2022 | S | Guidance trades diversity for sample quality | unknown |
| [2206.08428](https://arxiv.org/abs/2206.08428) | EyeNeRF: A Hybrid Representation for Photorealistic Synthesis, Animation and Relighting of Human Eyes | 2022 | E | Explicit eye surface for refraction and glints, implicit model for skin around it | unknown |
| [2202.04533](https://arxiv.org/abs/2202.04533) | NIMBLE: A Non-rigid Hand Model with Bones and Muscles | 2022 | H | Hand model with 20 bones and 7 muscle groups | Repo MIT; asset terms unknown |
| [2201.02610](https://arxiv.org/abs/2201.02610) | Embodied Hands: Modeling and Capturing Hands and Bodies Together | 2022 | H | MANO hand model learned from about 1,000 scans of 31 people | Available; non-commercial research licence |
| [2002.09797](https://arxiv.org/abs/2002.09797) | Reliable Fidelity and Diversity Metrics for Generative Models | 2020 | S | Density and coverage are more reliable than precision and recall | Code MIT |
| [1906.12320](https://arxiv.org/abs/1906.12320) | PointFlow: 3D Point Cloud Generation with Continuous Normalizing Flows | 2019 | S | Point cloud generation with flows; an early source for shape-set evaluation | Code MIT; weights unknown |
| [1504.04909](https://arxiv.org/abs/1504.04909) | Illuminating search spaces by mapping elites | 2015 | S | Keeps the best item in each cell of a feature grid, giving many good and different results | unknown |

## Not verified

- No experiment was run. Every pass line and sample size is our own choice.
- Licences marked unknown. FlashVDM and the 3D memorisation repo had moved, so their licences were not confirmed.
- Hardware behind commercial generation times. Tripo and Rodin timing was not found in official pages.
- Whether PIS, UniRig or Make-It-Animatable run on a Mac. Papers and READMEs checked did not settle it.
- Whether FLiTo or TripoSR runs well on this Mac (M6, 24 GB). FLiTo's Mac times are from an M5 Max.
- Foot and toe quality. I found almost no direct evidence.
- Cartoon eye appeal. I found no arXiv measure, and read only the abstract of the one perception study cited.
- Production eye practice beyond the Unity page. Epic and Disney material was not opened.
- TRELLIS.3 generation time. I did not find one in the paper text.

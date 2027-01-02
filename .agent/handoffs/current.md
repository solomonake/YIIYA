## Usable 3D engine (2027-01-02)

Branch `claude/usable-3d-engine`. Draft pull request open, not merged or deployed.

Generation faults found by running the real path, all fixed here with tests:
- TRELLIS.2 changed its Space on 2026-12-02; our first-choice generator called an address that no longer exists.
- Hunyuan3D-2 accepted no connection, used its whole 90 s and then ended the run. Connections now stop at 12 s and move on.
- The free picture service allows one new picture per 45 s per network. We asked for each picture twice. Now once, with waiting.
- Every object in a scene shared one picture. Cartoon prompts asked for a photo. One used-up quota blocked everyone.
- STL export ignored the skeleton (squashed), wrote metres as millimetres, and lay on its back.
New: `lib/scene/stability.ts` adds a standing result to the validation report. `height_mm` sets the print height.
Each attempt now records its time.

Timing, one anonymous run each, not a rate: 135.8 s before and 11.5 s after, both by Stable Fast 3D.
TRELLIS.2's new address is unproven: the run hit its quota before generating. Evidence: `docs/benchmarks/2027-01-02`.

Homepage: Tobi, Sprout, Nova and Dino walk, wave and idle. Luffy was removed because the character belongs to someone else.
Styles, eyes, hands, legs and print results: `tools/character-lab/README.md`. Research: `docs/research`.
New hands and unique eyes are on the homepage characters (`tools/character-lab/fit.py`).
Not done: styles on web files, new legs on characters, a trained model, a real phone, a physical print, human ratings.
Human boundaries: merge, deploy, spending, downloads, Hugging Face upload.
Next exact action: run 30 fixed prompts with a signed-in Hugging Face token and report the success rate and times.

## Reconstruction-quality benchmark

Branch `cursor/reconstruction-quality-benchmark-1ec2`. One command:
`npm run benchmark:reconstruction`. Live anonymous race was attempted for
TRELLIS.2, Hunyuan3D-2, SF3D, and InstantMesh; all four failed on Hugging Face
quota and produced no GLBs. Saved reference GLBs were scored. Report:
`docs/benchmarks/reconstruction-quality.md`. No merge, deploy, or paid calls.

Local proof: typecheck exit 0; 569 tests / 73 files; lint exit 0 with existing
warnings. Next exact action: open the PR and wait for CI.

## SOL-54 sign-in initialization recovery

Base 79b7baf, branch codex/session-recovery. User authorized next production
improvement through merge/deploy. Plan: bound startup session reads, catch errors,
let auth events supersede old reads, provide one shared provider per Library and
Studio page with retry UI, test races/cleanup and SDK read, browser local fixtures,
then full checks/PR/CI/merge/READY/live signed-out verification. Public marketing
pages retain their existing auth-free initialization. No RLS, credentials, schema
or telemetry changes. No paid calls or real two-account production claim.

Local verification: 547 tests/70 files, typecheck/lint/build passed. Actual SDK
signed-out session read passed; races/retry/shared state covered by 12 tests.
Browser fixture using actual Library/provider: startup rejection, keyboard Enter
retry, recovered signed-out view. At 390px button44px, no horizontal overflow,
no raw backend error. Temporary static fixture removed; release chunks checked.
Startup deadline bounds UI waiting; underlying SDK session read is not aborted.

## SOL-53 Library recovery release

User explicitly requested implementation, checks, merge and production release.
Isolated branch codex/library-recovery starts at b406c7e. Scope is the Library
page, session-keyed LibraryAssets component and recovery tests. Plan: replace
independent error/assets state with loading/error/ready, add retry, abort stale
queries and bound loads, verify using SDK transport stubs and browser fixtures,
then final suite/typecheck/lint/build, PR/CI, merge, READY and live signed-out UI.
No schema/RLS/credential or telemetry changes. Queries filter existing owner_id;
RLS remains the authorization boundary. Personal downloads/asset tiles retained.
Real authenticated two-account production verification is not claimed.
Local production fixture used the actual Supabase browser client against a
same-origin temporary REST route: initial query error, Enter on retry, recovered
asset list, account-keyed results swapped. At 390 px retry measured 44 px high,
page width 390, no raw backend error shown. Fixtures removed before final build.
Session key uses user ID and last_sign_in_at to reset fresh same-user logins.
Tests cover rejection, timeout, stale completions, logout/relogin and SDK query.
Final local gates: 535 tests across 69 files; typecheck, lint and build passed.
Release manifest/chunks contain no test fixture route or local stub configuration.


## Recovery pages release

Direct Solo instruction: push/merge this recovery work, get it live, then identify
the next production improvement. Branch codex/recovery-release carries Claude's
b3a1f28 onto d5f39c4 plus retry interaction checks and mobile consent layout fix.
On recovery pages below 640 px, optional consent flows below main content.
Telemetry configuration and capture calls are unchanged.

Local production fixture checks: transient error recovered after clicking Try
again; persistent errors retained links and hid raw messages. At 390 px consent
position was static below main, no horizontal overflow. Retried with unset,
denied and granted local consent; recovery links worked. Both boundary reset
callbacks tested with React test renderer. Temporary throwing routes removed.

Final local gates: 524 tests/68 files, typecheck, lint and production build passed.
Final route manifest contains neither temporary review route.

Plan: PR, CI, merge, production READY + live 404
verification. Then record next candidate: library loading/error state lacks a
retry and does not reset old error/assets when the signed-in user changes.

## Current follow-up: SOL-52 Photo Studio outline evidence

PR 31 merged as b4685b8 and production deployment dpl_HUhKmUQRq5tBecyxBHvCnEMULsFd
is READY. Public smoke confirms non-GLB upstream pages return 502 from proxy and
conversion; creation guide remains 200.

Deployment-trace follow-up: externalizing Draco alone did not trace its WASM.
Explicit trace includes plus scripts/check-asset-runtime.mjs now enforce decoder
and validator presence in all four asset/interpret routes. Negative omission
check fails; an isolated copy of traced decoder files initializes successfully.

Branch codex/photo-outline-evidence exposes per-view and weakest construction
outline overlap, explicitly excluding hidden geometry and full fidelity. Cached
GLB bytes and local evidence JSON share SHA-256. Browser downloads matched the
supplied bonsai hash and 25,068 triangles; desktop/mobile checked. No upload or
paid provider call. Final local suite: 515 tests/67 files. Typecheck, lint and
build pass; build enforces asset runtime traces. Capped validator reports reject
incomplete acceptance. See docs/ASSET_ACCEPTANCE.md for separate server/local scope.

## Current delivery: SOL-51 binary acceptance

Branch `codex/asset-acceptance-gate` from `90078d1` implements yiiya-glb-v1.
See docs/ASSET_ACCEPTANCE.md. Full binary validation precedes hosted generation,
restyle acceptance, mirroring, proxy delivery and conversion. Private receipts
bind checks to input SHA-256. Photo fidelity, printability and animation readiness
remain not assessed. On-device Photo Studio exports are outside this gate.
Verification: 511 tests passed, typecheck/lint/build passed with existing warnings.
Production-bundle HTTP fixtures accept uncompressed and Draco mug geometry with
24,420 triangles and reject invalid content before delivery. Dev scan smoke passed
with expected free-only worker-unavailable result. Production-mode local scan
admission fails closed without database rate-limit configuration, as designed.
No paid provider calls or customer asset publication used for verification.

## 2026-11-14: How it works visitor guide

Added public /how-it-works under SOL-25 with separate on-device/hosted paths, supported exports and honest shape/scale/AR limits. Homepage footer links to it. Sitemap, canonical/OG/Twitter and consented pageview allowlist include the route. No asset visibility/public gallery changes. Targeted SEO and analytics tests pass; CI and live route/visual verification follow. Existing issue remains open for gallery/OG model sharing scope.

## 2026-11-14: Persist scan IDs as UUIDs

Live PR24 validation passed shared admission but scan creation failed: randomId produced scan-/job-prefixed strings for UUID database columns. Use node:crypto randomUUID for every persisted scan/session/job/upload/asset/export identifier. Added a REST stub that rejects non-UUID inserts and checks session/job linkage, including when browser crypto is absent. No provider calls. Follow-up production smoke must create one fixture, verify 401/403/200 access behavior and clean it.

## 2026-11-14: PR24 shared storage and delivery release

Merged production main 874dafd. Capture and OBJ export conflicts retain both current siteUrl and PR24 delivery fixes. Added service-only atomic rolling-window RPC on the existing rate_limits ledger, used only when Upstash is unconfigured; configured backend failures stay fail-closed. Shared upload allowance migration 0006 is also required. Migration/test/release results belong in PR24 and SOL-46. Free-only remains the default; no paid provider calls or new account provisioning.

## 2026-11-14: Consent analytics reconciled for production

Merged main 8ce8dd3 into PR 23. Kept current metadata, landing cast and legacy routes. Resolved only handoff/metrics conflicts. Consent analytics replaces Vercel Analytics on React pages; static Photo Studio pages remain outside coverage. Events count attempts/clicks, not completed conversions or monthly people. See docs/ANALYTICS_SCOPE.md. Current validation and release evidence belong in PR 23 and SOL-46. No configuration or provider changes.

## 2026-11-14: PR 25 reconciled with current main

Merged main d21e608 into the existing landing PR branch. The only conflict was app/page.tsx. Kept main's server metadata wrapper byte-for-byte and moved PR 25's client UI into app/landing-page.tsx. Root metadataBase and current origin helpers remain; the experimental description from PR 25 remains. Legacy redirects and sitemap changes from main remain.

Local diff whitespace check passed. CI and Vercel preview checks run after this commit; see PR 25 for current results. No production merge in this run. Character naming and DinoRing redistribution decisions still gate production. Next exact action: verify current-head CI, preview canonical/OG, cast markup and legacy routes before owner review.

## 2026-11-11 · Search setup uses the live origin

Branch `cursor/fix-search-site-url-4e57`. Not merged, not deployed.

`NEXT_PUBLIC_SITE_URL` is the only public origin. Unset, it is `https://yiiya.vercel.app`. robots.txt has no `Host` line. The sitemap is `/`, `/app`, `/photo-studio`, `/photo-studio/mug`, and `/research/mug`. `/gallery` and `/p/[slug]` are not routes, so they are not listed. Homepage, `/app`, and the three photo documents have a canonical that matches `og:url`.

Proof: `tsc --noEmit` exit 0; vitest 184/184; `npm run build` exit 0 with `NEXT_PUBLIC_SITE_URL` unset. Local `next start` rendered `/robots.txt` with `Sitemap: https://yiiya.vercel.app/sitemap.xml` and no `Host`. Each sitemap path returned 200 locally. `/gallery` returned 404. The Vercel project has no `NEXT_PUBLIC_SITE_URL`, so this default is what production will use after a human deploy.

Next exact action: a human reviews the PR and deploys. Do not buy a domain.

## Round 25 · Cutouts on cluttered backdrops (Claude, 2026-11-09)

Branch `claude/foreground-isolation-r25`, worktree `.claude/worktrees/foreground-r25`, based on `origin/main` 6be1cd0. Not merged, not deployed. The main checkout holds Kori's uncommitted rounds 4 to 24; this section does not replace that handoff.

The Photo Studio cutout was rebuilt in `features/photo-studio/isolation.mjs` and the studio now takes a closer second look at small subjects (`frame.mjs`). On 15 YCB photographs the cutout's overlap with the publisher masks rose from 0.779 to 0.888 framed on the object and 0.685 to 0.881 on the whole photo. The two-photo mesh at unseen angles rose from 0.525 to 0.711 and 0.603 to 0.766. The mug lost two points framed on the object. On SRL Labs 001's 280 held-back generated scenes the mean went from 0.8435 to 0.8506 with one large loss. Results, ablation and limits: `docs/PHOTO_CUTOUT_BENCHMARK.md`. Evidence: `outputs/delivery-round-025-foreground/` in the main checkout.

The mug builder imports `isolation-classic.mjs` and its bundle is byte-identical to a build of main. Typecheck exit 0, 176 tests pass, the studio rebuilt the example (25,068 triangles) and two whole-frame drill photos (17,688 triangles, 0.09 s) in a local browser. `next build` did not complete in the worktree: it has no `node_modules` of its own and the disk filled up, so the production build is unverified.

Blind run on four unseen YCB objects (plan locked first, run once): mesh at unseen angles 0.728 to 0.749 framed on the object and 0.638 to 0.733 on whole photos. The pass line of +0.03 on both was met only on whole photos. No object fell by more than 0.003. A perfect cutout gives 0.756, so on framed photos the carve is now the limit, not the cutout. Evidence: `outputs/delivery-round-025-foreground/blind/`. Next exact action: Solo decides whether to merge with this mixed result; the next gain on framed photos is in the carve (Kori's lane) and in people and white-on-white subjects (cutout).

# Current agent checkpoint

Generated: 2026-07-21 (Claude session — **phone-companion orbit (a) built on
branch `feat/phone-companion-orbit`, NOT merged**). **Next phase: fast-preview
tier (b) or `/app` UX overhaul (c) — founder's call.**

> Read this + `git fetch origin` first. The local checkout goes stale silently.
> Strategy source: `docs/PRODUCT_STRATEGY_2026-07.md`. Merge to `main`
> auto-deploys to Vercel prod — re-confirm with the founder before each push.
>
> **Uncommitted-to-main:** phone-companion orbit lives on branch
> `feat/phone-companion-orbit` (commit `b037ea8`), awaiting founder review before
> merge/push. `git checkout feat/phone-companion-orbit` to continue it.

## State — what shipped this session (all on `main`, deployed)

Commits `94005c4..2f7588e`:

| Commit | Shipped |
|--------|---------|
| `a4d3080` | Realism phases 1-3 + free-first cost mode in the `/app` cascade (`lib/interpret-pipeline.ts`): TRELLIS 2048 textures for high-poly; opt-in fal-Hunyuan octree/steps knobs; `isPersonSubject()` face routing + a `[CAPTURE]` "use Orbit" tip; Rodin provider (opt-in `FAL_ENABLE_RODIN`); `YIIYA_FREE_FIRST=1` tries free HF/Tripo/Meshy before paid fal. |
| `f234161` | Real pycolmap SfM→dense→Poisson reconstruction in the Modal worker (`services/reconstruction_worker/modal_app.py`), flag-gated `YIIYA_ENABLE_COLMAP`, fully guarded fallback. `COLMAP.md` spec. |
| `2f7588e` | **Device-aware + guided orbit** (`app/capture/page.tsx`): orbit offered only on mobile (`pointer:coarse`/UA), device-correct camera facing, progress ring + directional coaching, explicit retry. Portable `Dockerfile.colmap` + `server.py` + `DOCKER.md` for Cloud Run GPU. |

**Proof:** `tsc --noEmit` clean; 127/127 vitest; `modal_app.py`/`server.py`
py_compile OK.

**NOT verified (needs founder — device + credits):** live orbit visuals
(ring/coaching), any generation quality delta, the Rodin/Hunyuan fal schemas,
the trimesh repair (Modal-only), the COLMAP container (needs the built GPU
image). All are gated/guarded so a wrong assumption degrades, never breaks the
working single-image path.

## SHIPPED (on branch, not merged) — Phone-companion orbit (option a)

Branch `feat/phone-companion-orbit`, commit `b037ea8`. Awaiting founder merge.

**What was built (exactly the design below):**
- `lib/capture-session.ts` — Upstash-backed session store (`createSession`,
  `getSession`, `putSession`, `submitSessionViews`), 600s TTL, in-memory
  dev/test fallback. URLs only in KV, never base64. Tests:
  `lib/capture-session.test.ts` (9) + `lib/capture-session-route.test.ts` (5).
- `app/api/capture-session/route.ts` (POST create → `{id, captureUrl}`) and
  `app/api/capture-session/[id]/route.ts` (GET poll → `{status, views}`, 404 on
  expiry; POST submit accepts hosted URLs OR base64 frames hosted server-side).
- `lib/vercel-blob.ts` — added reusable `uploadImageToBlob()`.
- `app/capture/page.tsx` — companion mode: `?session=<id>` diverts a successful
  orbit to the session ("Sent to your laptop ✓") instead of local navigation;
  header shows "· LINKED TO LAPTOP".
- `components/phone-companion-orbit.tsx` + `components/yiiya-workspace.tsx` —
  laptop-only "📱 Orbit with phone" button (below the ref drop zone) → QR modal
  (`qrcode.react` dep added) → polls every 2s → hydrates views → sets a
  multi-view `ReferenceImage` → fires the SAME `?autoGenerate=1` path.

**Acceptance criteria — status:**
- [x] Laptop shows a scannable QR; phone opens straight into the orbit flow
      (LINKED banner + companion submit wired).
- [x] Data path proven end-to-end LIVE (dev server): laptop button → QR modal →
      simulated phone submit → laptop detected ready → set `orbit-front.png`
      (+additionalViews) → fired the generation cascade. Stopped at "No 3D
      provider configured" — expected locally.
- [x] Session expires cleanly; stale/invalid id → 404 → friendly retry.
- [x] URLs only in Redis; QR carries only the opaque id.
- [x] Single-image + mobile-native orbit paths untouched.

**Proof:** `tsc --noEmit` clean; `next lint` clean; **141/141 vitest** (was 127).

**NOT verified (needs founder — device + credits):** real phone-camera orbit
(camera-gated), the resulting mesh quality on a deployed env, and the
base64→Blob submit path (needs `BLOB_READ_WRITE_TOKEN`; the hosted-URL submit
shape is what the live test used). Upstash keys must be set in prod so sessions
survive across serverless instances (the in-memory fallback is single-process).

## (superseded design notes — Phone-companion orbit)

**Goal (falsifiable):** A laptop user clicks "Orbit with phone", scans a QR with
their phone, walks around the object on the phone, and within ~10s the laptop
`/app` auto-generates from the 3 orbit views — no app install, no cable.

**Why this / evidence:** Founder's laptop demos can't orbit (fixed webcam), so
recruiter demos are stuck on hallucinated single-image busts. This unlocks
orbit-quality on the laptop, which is the recruiter story. Latency is NOT a
blocker: nothing is streamed — the phone does the orbit + segmentation locally
and only uploads 3 finished PNGs; the laptop polls. Seconds, not real-time.

### Design (grounded in existing primitives)

```
Laptop /app  ──"Orbit with phone"──►  create session id  ──►  show QR of
   │                                                     <site>/capture?session=<id>
   │  polls GET /api/capture-session/<id> every 2s
   ▼
Phone opens that URL  ──►  existing /capture orbit flow runs (already built!)
   │  on success, instead of router.push, POST the 3 views to the session
   ▼
POST /api/capture-session/<id>  stores {front,left,back} view URLs (+status=ready)
   ▼
Laptop poll returns ready  ──►  setReferenceImage({...additionalViews})  ──►
   router.push("/app?autoGenerate=1")   (this path ALREADY works — workspace
   consumes it at components/yiiya-workspace.tsx:860)
```

### Exact build list

1. **Session store** — use Upstash Redis (already wired: `@upstash/redis`, see
   `lib/security/rate-limit.ts:20-45` for the client pattern). New
   `lib/capture-session.ts`: `createSession()` → random id, `putSession(id,
   data)`, `getSession(id)`. TTL ~600s. Store `{ status: "pending"|"ready",
   views: string[] }` (blob URLs, not base64 — keep the KV small).
2. **API routes** (mirror `app/api/scan/jobs/route.ts` shape):
   - `POST /api/capture-session` → `{ id }`.
   - `GET  /api/capture-session/[id]` → `{ status, views }` (laptop polls).
   - `POST /api/capture-session/[id]` → phone submits view URLs (validate 3).
3. **Phone upload**: in `app/capture/page.tsx` `handleOrbit`, when a
   `?session=<id>` param is present AND `usable>=3`, upload the 3 view PNGs to
   Blob (reuse the `put` pattern from `lib/interpret-pipeline.ts:579
   uploadImageToBlob` — may need a small `/api/capture-session/[id]/upload` or
   client-side `@vercel/blob` upload), then POST the URLs to the session and show
   "Sent to your laptop ✓" instead of navigating.
4. **Laptop UI**: in `components/yiiya-workspace.tsx` (desktop reference-drop
   area ~line 541-565), add an "Orbit with phone" button → creates a session,
   renders a QR (add `qrcode` dep or a tiny inline SVG QR — prefer a lib), polls,
   and on `ready` fetches the view URLs → base64 → `setReferenceImage({...
   additionalViews})` → `router.push("/app?autoGenerate=1")`.
5. Reuse `app/capture/page.tsx`'s `isMobile` gate so the laptop-only button and
   phone-only submit behavior are correct.

### Acceptance criteria

- [ ] Laptop shows a scannable QR; phone opens straight into the orbit flow.
- [ ] Phone orbit success → laptop auto-generates within ~10s, mesh has real
      geometry (front/left/back), not a guessed backside.
- [ ] Session expires cleanly; a stale/invalid id shows a friendly "expired, retry".
- [ ] No base64 in Redis (URLs only); no secrets in the QR URL beyond the opaque id.
- [ ] Single-image + mobile-native orbit paths untouched.

### First executable action

Create `lib/capture-session.ts` with `createSession/getSession/putSession` over
Upstash (copy the redis() lazy-init from `lib/security/rate-limit.ts:42-45`),
plus a unit test in `lib/capture-session.test.ts`. Then the three API routes.
Build UI last so the data path is proven first.

## Human boundaries — what only the founder can do

- **Env before this works live:** `HUGGINGFACE_TOKEN` (free path), verify Rodin
  in fal playground → `FAL_ENABLE_RODIN=1`. Upstash keys already set (rate-limit
  uses them). Blob token already set.
- **Device testing:** every capture/orbit change needs a real phone + laptop; the
  agent cannot drive a camera.
- **Provider credits:** any live generation-quality check spends fal credits.
- **Modal/COLMAP:** deploying the reconstruction worker + building the CUDA image
  (see `COLMAP.md` / `DOCKER.md`) is founder infra work.

## Backlog (after phone-companion)

- (b) Fast-preview tier: show a low-texture mesh from the first provider in ~15s,
  hot-swap the 2K version — perceived-speed win. Cascade already returns the
  first valid mesh; add a "fast tier first" ordering.
- (c) `/app` workspace responsive/UX overhaul (mobile log panel, touch targets) —
  `components/yiiya-workspace.tsx`, the untouched large surface.
- `.usdz` converter worker (blocked on infra, not code — see prior notes).
- Frame segmentation before COLMAP SfM (rembg/SAM) for cluttered backgrounds.

## Operating notes that still hold

Machine-load triage before code triage (`uptime` first; this session ran at load
~16 — serialize tsc/vitest, never run them in parallel). `tsc --noEmit` +
`vitest run` are the real local gates. Only deployed envs generate (local
provider keys empty). On-device MediaPipe segmentation runs in the browser, not
the server. Capture/orbit changes are camera-gated → verify on a real device and
report the gap; do not claim live-verified without one.

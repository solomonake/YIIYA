# SOL-17 delivery baseline

Verified 2026-12-14 on Vercel preview deployment `dpl_B4WugfeKNz9paz2zeHaKqBPmznwm` (commit `77b241e`, branch `cursor/generation-analytics-3618`). Preview host: `yiiya-oe86tghgi-precious-muwanguzis-projects.vercel.app`. The deployment state was READY. This note does not change runtime behavior.

Preview and development builds do not send events to PostHog. Only production on `yiiya.vercel.app` does, and only after consent. No generation was started on the preview, and no provider was called.

## Routes

Each path below returned HTTP 200 on that preview. Client routes were also opened in headless Chrome; `/app?internal=1` rendered the Studio shell ("YIIYA · 3D STUDIO", ready log, photo and voice controls).

| Path | What loaded |
| --- | --- |
| `/` | Landing. Title "YIIYA — Voice-First 3D Asset Studio". |
| `/app` | Studio shell. |
| `/how-it-works` | Guide. Heading "Start with an object." |
| `/library` | Library shell. |
| `/view` | Share viewer shell. Title "3D asset · YIIYA". No asset id was supplied. |
| `/capture` | Capture shell. |
| `/photo-studio` | Static Photo Studio. Heading "Build from photos". |
| `/photo-studio/mug` | Static mug study. Heading "Model a mug". |
| `/research/mug` | Static reconstruction note. |
| `/scan/00000000-0000-4000-8000-000000000001` | Scan page shell. Heading "3D scan from your phone". This was not a created scan. |
| `/robots.txt`, `/sitemap.xml` | Both 200. |

## Events

The preview Studio bundles `app/app/page-c540e56ec9e2469b.js` and `app/layout-18cf48e5eaacffe4.js` contain `generation_started`, `generation_succeeded`, `generation_failed`, `duration_ms`, `error_category`, `is_internal`, and `studio_generation_requested`.

In headless Chrome on that preview:

- `/app?internal=1` set `localStorage["yiiya.analytics-internal.v1"]` to `1`.
- `/app?internal=0` removed that key.
- The page made no request to PostHog.

With consent on production, the client can send:

| Event | Properties beyond route |
| --- | --- |
| `$pageview` | `is_internal` |
| `studio_generation_requested` | `is_internal` |
| `generation_started` | `mode` (`voice`, `photo`, or `text`), `is_internal` |
| `generation_succeeded` | `mode`, `duration_ms`, `is_internal` |
| `generation_failed` | `error_category` only (`no_mesh`, `request`, `network`, `stalled`, `pipeline`, `empty`), `is_internal` |
| `export_requested` | `format`, `is_internal` |

Payload rules and the cases that are neither success nor failure are in `docs/ANALYTICS_SCOPE.md`. Unit tests in `lib/analytics/core.test.ts` check the allowlist. Those tests do not prove a production PostHog ingest.

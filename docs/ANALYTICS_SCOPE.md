# Optional usage analytics

The React app replaces Vercel Analytics with a consent prompt and minimal PostHog events. Refusal, unset consent, DNT=1 and GPC=true prevent capture. Visitors can reopen preferences and revoke consent. Local storage holds the consent choice and, when `?internal=1` has been opened, an internal-traffic flag. Visit IDs are in memory and reset on reload. Failed storage reads fail closed. Revocation aborts pending requests but cannot retract requests already received.

Only production on yiiya.vercel.app can send events. The client accepts the exact https://us.i.posthog.com endpoint and a configured public project key. Preview and development builds do not send. Never change production configuration just to test a preview.

| Event | Coverage | Interpretation |
| --- | --- | --- |
| $pageview | React routes /, /app, /how-it-works, /library, /view, /capture, /scan/:id | Consented page event |
| studio_generation_requested | Main studio before stream request | Attempt, not successful generation |
| generation_started | Main studio once a non-cached generation is underway, or immediately before a failed attempt that never reached that point | Start. Mode is voice, photo or text |
| generation_succeeded | Main studio after a non-cached asset arrives | Success. Properties are mode and duration_ms only |
| generation_failed | Main studio when that attempt fails | Failure. Property is error_category only: no_mesh, request, network, stalled, pipeline or empty |
| export_requested | Main workspace asset-card download link | Click, not completed download |

Every consented event also includes `is_internal`. Opening any page with `?internal=1` stores that flag for the browser; `?internal=0` clears it. The query string itself is not sent. `duration_ms` is whole milliseconds from the first non-cache progress event until the asset arrives, and values above 2 hours are stored as 2 hours. Library cache reuse, a clarifying question and a user cancellation are neither success nor failure. Local in-browser edits are not generation events.

Static Photo Studio routes and library export clicks are not covered. No events prove cloud save/reopen, successful export or AR use. Do not use visit IDs as monthly deduplicated people, or combine events, people and revenue into one metric. There is a 50-event page-lifetime cap; failed events are not retried, so counts can underreport.

Payloads contain allowlisted event, route, format, mode, duration_ms, error_category and is_internal data, a random visit ID and the public project key. Query strings, hashes, scan IDs, prompts, photos, voice, email and raw error text are not included. No SDK autocapture or recordings are installed. Requests omit credentials and referrer and reject redirects. The receiver still receives normal network transport data; server-side privacy settings require separate verification.

Before release, run lint, typecheck, tests, build and Scan Platform. Check rendered metadata and legacy routes on preview. In the browser, verify initial refusal, saved refusal after reload, reopening preferences, Allow, Turn off, and persistence. Preview transport remains disabled throughout. Core tests use a stub transport for consent/revocation, privacy signals, payload allowlists, failure handling and cross-tab changes. These tests do not prove real PostHog ingestion.

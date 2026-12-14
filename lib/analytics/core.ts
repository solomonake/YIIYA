export const CONSENT_KEY = "yiiya.analytics-consent.v1";
export const INTERNAL_KEY = "yiiya.analytics-internal.v1";
export type Consent = "granted" | "denied" | "unset";
export type DeliveryStatus = "disabled" | "not_configured" | "privacy_blocked" | "no_consent" | "idle" | "sending" | "accepted" | "rejected" | "network_error";
export type GenerationMode = "voice" | "photo" | "text";
export type GenerationErrorCategory = "no_mesh" | "request" | "network" | "stalled" | "pipeline" | "empty";
export type AnalyticsEvent = "$pageview" | "studio_generation_requested" | "generation_started" | "generation_succeeded" | "generation_failed" | "export_requested";
export type CaptureInput = { format?: unknown; mode?: unknown; durationMs?: unknown; errorCategory?: unknown };
const FORMATS = new Set(["glb", "obj", "usd", "usdz", "stl", "fbx"]);
const MODES = new Set<GenerationMode>(["voice", "photo", "text"]);
const ERROR_CATEGORIES = new Set<GenerationErrorCategory>(["no_mesh", "request", "network", "stalled", "pipeline", "empty"]);
const KNOWN_EVENTS = new Set<AnalyticsEvent>(["$pageview", "studio_generation_requested", "generation_started", "generation_succeeded", "generation_failed", "export_requested"]);
export const MAX_GENERATION_DURATION_MS = 2 * 60 * 60 * 1000;

/** `?internal=1` marks this browser; `?internal=0` clears it. Only the flag is stored. */
export function syncInternalFlag(search: string, storage: Pick<Storage, "getItem" | "setItem" | "removeItem">): boolean {
  try {
    const value = new URLSearchParams(search).get("internal");
    if (value === "1") storage.setItem(INTERNAL_KEY, "1");
    else if (value === "0") storage.removeItem(INTERNAL_KEY);
    return storage.getItem(INTERNAL_KEY) === "1";
  } catch { return false; }
}

export type GenerationTransport = "ok" | "request" | "network" | "stalled" | "cancelled" | "exception";
export type GenerationRunState = {
  sawAsset: boolean; sawClarify: boolean; cacheHit: boolean;
  errorCategory: GenerationErrorCategory | null; transport: GenerationTransport;
};
export type GenerationOutcome =
  | { type: "success" }
  | { type: "failure"; errorCategory: GenerationErrorCategory }
  | { type: "none" };

export function resolveGenerationOutcome(state: GenerationRunState): GenerationOutcome {
  if (state.cacheHit) return { type: "none" };
  if (state.sawAsset) return { type: "success" };
  if (state.transport === "cancelled") return { type: "none" };
  if (state.transport === "request") return { type: "failure", errorCategory: "request" };
  if (state.transport === "network") return { type: "failure", errorCategory: "network" };
  if (state.transport === "stalled") return { type: "failure", errorCategory: "stalled" };
  if (state.transport === "exception") return { type: "failure", errorCategory: "pipeline" };
  if (state.errorCategory) return { type: "failure", errorCategory: state.errorCategory };
  if (state.sawClarify) return { type: "none" };
  return { type: "failure", errorCategory: "empty" };
}

function generationFields(event: AnalyticsEvent, input: CaptureInput): Record<string, string | number> | null {
  if (event === "export_requested") {
    return typeof input.format === "string" && FORMATS.has(input.format) ? { format: input.format } : null;
  }
  if (event === "generation_started") {
    return typeof input.mode === "string" && MODES.has(input.mode as GenerationMode) ? { mode: input.mode } : null;
  }
  if (event === "generation_succeeded") {
    const modeOk = typeof input.mode === "string" && MODES.has(input.mode as GenerationMode);
    const durationOk = typeof input.durationMs === "number" && Number.isInteger(input.durationMs) && input.durationMs >= 0 && input.durationMs <= MAX_GENERATION_DURATION_MS;
    return modeOk && durationOk ? { mode: input.mode as string, duration_ms: input.durationMs as number } : null;
  }
  if (event === "generation_failed") {
    return typeof input.errorCategory === "string" && ERROR_CATEGORIES.has(input.errorCategory as GenerationErrorCategory)
      ? { error_category: input.errorCategory } : null;
  }
  return {};
}
export function allowedRoute(path: string): string | null {
  const clean = path.split(/[?#]/, 1)[0];
  if (["/", "/app", "/how-it-works", "/library", "/view", "/capture"].includes(clean)) return clean;
  if (/^\/scan\/[^/]+$/.test(clean)) return "/scan/:id";
  return null;
}
export function createAnalytics(options: {
  enabled: boolean; token: string; host: string;
  storage: Pick<Storage, "getItem" | "setItem">;
  privacyBlocked: () => boolean; randomId: () => string; fetch: typeof fetch;
  isInternal?: () => boolean;
}) {
  const endpoint = options.host === "https://us.i.posthog.com" ? `${options.host}/i/v0/e/` : null;
  const configured = options.enabled && !!endpoint && /^[A-Za-z0-9_-]{16,200}$/.test(options.token);
  let locallyDenied = false;
  let visitId: string | null = null;
  let lastPage: string | null = null;
  let sent = 0;
  let delivery: DeliveryStatus = "idle";
  let revision = 0;
  function status(): DeliveryStatus {
    if (!options.enabled) return "disabled";
    if (!configured) return "not_configured";
    if (options.privacyBlocked()) return "privacy_blocked";
    if (consent() !== "granted") return "no_consent";
    return delivery;
  }
  const pending = new Map<AbortController, ReturnType<typeof setTimeout>>();
  function consent(): Consent {
    if (locallyDenied) return "denied";
    try {
      const value = options.storage.getItem(CONSENT_KEY);
      return value === "granted" || value === "denied" ? value : "unset";
    } catch { return "unset"; }
  }
  function stop() {
    revision++; delivery = "idle";
    pending.forEach((timeout, controller) => { clearTimeout(timeout); controller.abort(); }); pending.clear();
    visitId = null; lastPage = null;
  }
  function syncConsent() {
    if (consent() !== "granted" || options.privacyBlocked()) stop();
  }
  function setConsent(value: "granted" | "denied"): boolean {
    if (value === "denied") { locallyDenied = true; stop(); }
    try { options.storage.setItem(CONSENT_KEY, value); }
    catch { stop(); return false; }
    locallyDenied = value === "denied";
    syncConsent();
    return true;
  }
  function internalFlag(): boolean {
    try { return options.isInternal?.() === true; } catch { return false; }
  }
  function capture(event: AnalyticsEvent, pathname: string, input: CaptureInput = {}): void {
    syncConsent();
    if (!configured || options.privacyBlocked() || consent() !== "granted" || sent >= 50) return;
    const route = allowedRoute(pathname);
    if (!route || !KNOWN_EVENTS.has(event)) return;
    if (event === "$pageview" && lastPage === route) return;
    if (event !== "$pageview" && route !== "/app") return;
    const extra = generationFields(event, input);
    if (!extra) return;
    try {
      visitId ??= options.randomId();
      if (!/^[A-Za-z0-9-]{16,64}$/.test(visitId)) { stop(); return; }
      const properties = { route, $pathname: route, schema_version: 1,
        $process_person_profile: false, $geoip_disable: true, is_internal: internalFlag(), ...extra };
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      pending.set(controller, timeout);
      if (event === "$pageview") lastPage = route;
      sent++;
      const requestRevision = ++revision;
      delivery = "sending";
      // No SDK, automatic properties, retry queue, cookies, referrer or redirects.
      void options.fetch(endpoint!, { method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
        redirect: "error", signal: controller.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: options.token, distinct_id: visitId, event, properties })
      }).then(response => {
        if (requestRevision === revision) delivery = response.ok ? "accepted" : "rejected";
      }).catch(() => {
        if (requestRevision === revision) delivery = "network_error";
      }).finally(() => { clearTimeout(timeout); pending.delete(controller); });
    } catch { stop(); /* Optional telemetry must never break a Studio action. */ }
  }
  return { consent, setConsent, syncConsent, capture, stop, status };
}

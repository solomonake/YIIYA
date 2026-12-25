/**
 * Shared rolling-window limits via Upstash, or the existing Supabase ledger.
 *
 * Free tier: https://upstash.com  (10k commands/day on free plan)
 * Docs:      https://upstash.com/docs/redis/sdks/ratelimit-ts/overview
 *
 * Named limiters:
 *   - interpret  : 30 req / 5min per identity — burst/abuse guard on the
 *                  intent endpoint (covers edits, clarifies, and generations)
 *   - generate3d : the daily FREE-GENERATION quota per identity. This is the
 *                  "how many 3D models can I make today" cap the user actually
 *                  feels. Tunable via YIIYA_FREE_GENERATIONS_PER_DAY (default
 *                  10). This counts admitted requests, not provider attempts,
 *                  generated scene slots or dollars; it is not a cost cap.
 *   - publish    : 20 req / 1h   per identity (writes a public artifact)
 *   - artifact   : 60 req / 5min per identity (model proxy and conversion)
 *
 * In-process fallback is restricted to development/tests. Production denies
 * requests when shared storage is absent, fails, or times out. Supabase is chosen
 * only when Upstash is unconfigured; backend failure never switches ledgers.
 */
import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";
import { isSupabaseRestConfigured, supabaseRestFetch } from "@/lib/supabase-rest";

export type LimiterName = "interpret" | "generate3d" | "publish" | "artifact";

type LimiterConfig = { tokens: number; window: `${number} ${"s" | "m" | "h"}` };

const FREE_GENERATIONS_PER_DAY = Math.max(
  1,
  Math.min(1000, Number.parseInt(process.env.YIIYA_FREE_GENERATIONS_PER_DAY ?? "10", 10) || 10)
);

const CONFIG: Record<LimiterName, LimiterConfig> = {
  interpret: { tokens: 30, window: "5 m" },
  generate3d: { tokens: FREE_GENERATIONS_PER_DAY, window: "24 h" },
  publish: { tokens: 20, window: "1 h" },
  artifact: { tokens: 60, window: "5 m" }
};

function hasUpstash(): boolean {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

let _redis: Redis | null = null;
function redis(): Redis | null {
  if (!hasUpstash()) return null;
  _redis ??= new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL!,
    token: process.env.UPSTASH_REDIS_REST_TOKEN!
  });
  return _redis;
}

const _limiters: Partial<Record<LimiterName, Ratelimit>> = {};
function limiter(name: LimiterName): Ratelimit | null {
  const r = redis();
  if (!r) return null;
  if (!_limiters[name]) {
    const { tokens, window } = CONFIG[name];
    _limiters[name] = new Ratelimit({
      redis: r,
      limiter: Ratelimit.slidingWindow(tokens, window),
      prefix: `yiiya:rl:${name}`,
      analytics: true
    });
  }
  return _limiters[name]!;
}

// In-memory fallback for dev only. Per-process, lost on restart.
const _fallback = new Map<string, { count: number; resetAt: number }>();
function fallbackCheck(name: LimiterName, identity: string) {
  const { tokens, window } = CONFIG[name];
  const windowMs = parseWindowMs(window);
  const key = `${name}:${identity}`;
  const now = Date.now();
  const entry = _fallback.get(key);
  if (!entry || entry.resetAt < now) {
    _fallback.set(key, { count: 1, resetAt: now + windowMs });
    return { success: true, remaining: tokens - 1, limit: tokens, reset: now + windowMs };
  }
  entry.count += 1;
  const success = entry.count <= tokens;
  return { success, remaining: Math.max(0, tokens - entry.count), limit: tokens, reset: entry.resetAt };
}

function parseWindowMs(w: `${number} ${"s" | "m" | "h"}`): number {
  const [n, unit] = w.split(" ") as [string, "s" | "m" | "h"];
  const mult = unit === "s" ? 1000 : unit === "m" ? 60_000 : 3_600_000;
  return Number(n) * mult;
}

/**
 * Check (and consume) one token for the given limiter + identity.
 * Identity is typically `${userId}` if authed, otherwise `ip:${hashedIp}`.
 */
export async function checkLimit(name: LimiterName, identity: string) {
  const unavailable = () => ({ success: false, remaining: 0, limit: CONFIG[name].tokens,
    reset: Date.now() + 60_000, unavailable: true });
  try {
    const l = limiter(name);
    if (!l) {
      if (isSupabaseRestConfigured("service")) {
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity));
        const identityHash = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
        const response = await supabaseRestFetch("rpc/consume_rate_limit", {
          method: "POST", headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(5000),
          body: JSON.stringify({ p_name: name, p_identity_hash: identityHash,
            p_tokens: CONFIG[name].tokens, p_window_ms: parseWindowMs(CONFIG[name].window) })
        }, "service");
        if (!response.ok) return unavailable();
        const value: unknown = await response.json();
        if (!value || typeof value !== "object") return unavailable();
        const result = value as Record<string, unknown>;
        if (typeof result.success !== "boolean" || result.limit !== CONFIG[name].tokens ||
            !Number.isSafeInteger(result.remaining) || Number(result.remaining) < 0 ||
            Number(result.remaining) > CONFIG[name].tokens ||
            !Number.isSafeInteger(result.reset) || Number(result.reset) <= Date.now() ||
            (!result.success && result.remaining !== 0) ||
            (result.success && Number(result.remaining) >= CONFIG[name].tokens)) return unavailable();
        return { success: result.success, remaining: Number(result.remaining), limit: CONFIG[name].tokens,
          reset: Number(result.reset), unavailable: false };
      }
      if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") return unavailable();
      return { ...fallbackCheck(name, identity), unavailable: false };
    }
    const res = await l.limit(identity);
    // The SDK can return success=true on timeout. Never treat that as a grant.
    if (res.reason === "timeout") return unavailable();
    return {
      success: res.success,
      remaining: res.remaining,
      limit: res.limit,
      reset: res.reset,
      unavailable: false
    };
  } catch {
    return unavailable();
  }
}

/**
 * Hash an IP into a stable opaque token. Avoids storing plaintext IPs.
 * Uses Web Crypto (Edge-compatible).
 */
export async function hashIp(ip: string): Promise<string> {
  const data = new TextEncoder().encode(`yiiya:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest.slice(0, 8)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Convenience header writer for Next.js Response objects.
 */
export function rateLimitHeaders(res: {
  limit: number;
  remaining: number;
  reset: number;
}): HeadersInit {
  return {
    "X-RateLimit-Limit": String(res.limit),
    "X-RateLimit-Remaining": String(res.remaining),
    "X-RateLimit-Reset": String(Math.ceil(res.reset / 1000))
  };
}

import { createHash } from "node:crypto";

// Styles whose reference picture must not be a photo. An image-to-3D model copies
// what it is shown, so a photo here turns a cartoon request into a realistic mesh.
const DRAWN_STYLE = /low.?poly|cartoon|toon|styli[sz]ed|hand.?painted|pixel|voxel|clay|flat|anime|chibi|cel.?shad|plush|toy|origami|papercraft/i;

export function studioPhotoPrompt(object: string, styleTags: string[], material: string): string {
  const style = styleTags.join(", ") || "realistic";
  const look = DRAWN_STYLE.test(style)
    ? "clean 3D character render, simple readable shapes, soft neutral lighting, sharp focus"
    : "studio product photography, eye-level, soft neutral lighting, photorealistic, sharp focus, high detail";
  return `single isolated ${object}, ${style}, ${material}, centered three-quarter view, pure white background, no shadow, ${look}, no text, no watermark`;
}

const FAILURE_THRESHOLD = 3;
const COOLDOWN_MS = 5 * 60_000;
const OUR_FAULT = /reference image fetch failed|needs a public image URL|not set/i;
const ACCOUNT_FAULT = /quota|unauthori[sz]ed|\b401\b|\b403\b|invalid (?:hf |access )?token|credentials/i;

/** Skips a provider for five minutes after three failures in a row, so one sleeping
 * Space does not cost every request a full timeout. Account problems such as a used-up
 * quota only count against the token that hit them. */
export class ProviderCircuit {
  private state = new Map<string, { failures: number; until: number }>();
  constructor(private now: () => number = Date.now) {}

  private accountKey(provider: string, token?: string) {
    return `${provider}#${token ? createHash("sha256").update(token).digest("hex").slice(0, 16) : "server"}`;
  }

  isOpen(provider: string, token?: string): boolean {
    return [provider, this.accountKey(provider, token)].some(key => {
      const entry = this.state.get(key);
      if (!entry || entry.failures < FAILURE_THRESHOLD) return false;
      if (this.now() <= entry.until) return true;
      this.state.delete(key);
      return false;
    });
  }

  record(provider: string, token: string | undefined, error: string | null | undefined): void {
    if (error && OUR_FAULT.test(error)) return;
    const key = error && ACCOUNT_FAULT.test(error) ? this.accountKey(provider, token) : provider;
    const failures = (this.state.get(key)?.failures ?? 0) + 1;
    // An account key can come from any visitor's token, so keep the map bounded.
    if (this.state.size >= 2_000 && !this.state.has(key)) this.state.delete(this.state.keys().next().value as string);
    this.state.set(key, { failures, until: this.now() + COOLDOWN_MS });
  }

  succeed(provider: string, token?: string): void {
    this.state.delete(provider);
    this.state.delete(this.accountKey(provider, token));
  }

  keys(): string[] {
    return Array.from(this.state.keys());
  }
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

export function attemptTimingLog(name: string, totalMs: number, attempts: Array<{ provider: string; ok: boolean; ms?: number }>): string {
  const parts = attempts.map(a => (a.ms === undefined ? `${a.provider} not run` : `${a.provider} ${seconds(a.ms)} ${a.ok ? "ok" : "failed"}`));
  return `[TIMING] "${name}" ${seconds(totalMs)}${parts.length ? ` total: ${parts.join(", ")}` : ""}`;
}

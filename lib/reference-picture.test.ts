import { describe, expect, it, vi } from "vitest";
import { ensurePicture, pictureQueue } from "./reference-picture";

const picture = () => new Response(new Uint8Array([1]), { headers: { "content-type": "image/jpeg" } });
const limited = (message = "Free limit reached: 1 image every 45 seconds per network. Retry after 18s, or") =>
  new Response(JSON.stringify({ error: { code: "FREE_LIMIT", message } }), { status: 402, headers: { "content-type": "application/json" } });
const clock = () => { let t = 0; return { now: () => t, sleep: vi.fn(async (ms: number) => { t += ms; }) }; };

describe("reference picture", () => {
  it("waits as long as the service asks, then uses the picture", async () => {
    const time = clock();
    const fetcher = vi.fn().mockResolvedValueOnce(limited()).mockResolvedValueOnce(picture());
    expect(await ensurePicture("https://x/y", { fetcher, ...time })).toEqual({ ok: true, dataUri: "data:image/jpeg;base64,AQ==" });
    expect(time.sleep).toHaveBeenCalledWith(19_000);
  });

  it("gives up within its time budget and says why", async () => {
    const time = clock();
    const fetcher = vi.fn(async () => limited());
    expect(await ensurePicture("https://x/y", { fetcher, ...time, budgetMs: 50_000 })).toEqual({ ok: false, reason: "busy" });
    expect(time.now()).toBeLessThanOrEqual(50_000);
    expect(fetcher.mock.calls.length).toBeLessThan(5);
  });

  it("does not accept an error page as a picture", async () => {
    const time = clock();
    const fetcher = vi.fn(async () => new Response("<html>", { headers: { "content-type": "text/html" } }));
    expect(await ensurePicture("https://x/y", { fetcher, ...time, budgetMs: 10_000 })).toEqual({ ok: false, reason: "unavailable" });
  });

  it("fetches scene pictures one at a time, because the limit is per network", async () => {
    let running = 0, most = 0;
    const ensure = async () => { most = Math.max(most, ++running); await Promise.resolve(); running--; return { ok: true as const, dataUri: "data:," }; };
    await Promise.all(pictureQueue(["a", "b", "c"], ensure));
    expect(most).toBe(1);
  });
});

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { checkLimit } = vi.hoisted(() => ({ checkLimit: vi.fn() }));
vi.mock("@/lib/security/rate-limit", async (original) => ({
  ...(await original<typeof import("@/lib/security/rate-limit")>()),
  checkLimit
}));

import { GET as proxy } from "@/app/api/3d/proxy/route";
import { GET as convert } from "@/app/api/3d/convert/route";

const source = encodeURIComponent("https://microsoft-trellis-2.hf.space/file=model.glb");
const stranger = encodeURIComponent("https://stranger-made-this.hf.space/file=model.glb");
const fetcher = vi.fn();
const grant = { success: true, remaining: 1, limit: 60, reset: Date.now() + 60_000, unavailable: false };

beforeEach(() => {
  vi.stubGlobal("fetch", fetcher);
  fetcher.mockReset().mockResolvedValue(new Response("no", { status: 404 }));
  checkLimit.mockReset().mockResolvedValue(grant);
});
afterEach(() => vi.unstubAllGlobals());

describe.each([
  { name: "proxy", get: proxy, url: (src: string) => `https://yiiya.test/api/3d/proxy?src=${src}` },
  { name: "convert", get: convert, url: (src: string) => `https://yiiya.test/api/3d/convert?to=stl&from=${src}` }
])("/api/3d/$name", ({ get, url }) => {
  const call = (src: string) =>
    get(new NextRequest(url(src), { headers: { "x-forwarded-for": "203.0.113.7" } }));

  it("refuses a Space that a stranger registered, without fetching it", async () => {
    expect((await call(stranger)).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("fetches from a pinned Space and counts it against the caller", async () => {
    await call(source);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(checkLimit).toHaveBeenCalledWith("artifact", expect.stringMatching(/^ip:[a-f0-9]+$/));
  });

  it("answers 429 over the limit, without fetching", async () => {
    checkLimit.mockResolvedValue({ ...grant, success: false, remaining: 0 });
    const response = await call(source);
    expect(response.status).toBe(429);
    expect(response.headers.get("X-RateLimit-Limit")).toBe("60");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("answers 503 when the limit cannot be checked, without fetching", async () => {
    checkLimit.mockResolvedValue({ ...grant, success: false, unavailable: true });
    expect((await call(source)).status).toBe(503);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

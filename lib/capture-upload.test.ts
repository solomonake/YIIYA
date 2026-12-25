import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { put, checkLimit } = vi.hoisted(() => ({ put: vi.fn(), checkLimit: vi.fn() }));
vi.mock("@vercel/blob", () => ({ put }));
vi.mock("@/lib/security/rate-limit", async (original) => ({
  ...(await original<typeof import("@/lib/security/rate-limit")>()),
  checkLimit
}));

import { POST } from "@/app/api/capture-session/[id]/route";
import { createSession } from "@/lib/capture-session";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([4, 0, 0, 0]), Buffer.from("WEBPVP8 ")]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const HTML = Buffer.from("<!doctype html><script>alert(1)</script>");
const LIMIT = 4 * 1024 * 1024;

async function submit(...images: { bytes: Buffer; mediaType?: string }[]) {
  const { id } = await createSession();
  return POST(
    new NextRequest(`https://yiiya.test/api/capture-session/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.7" },
      body: JSON.stringify({
        images: images.map(({ bytes, mediaType }) => ({ base64: bytes.toString("base64"), mediaType }))
      })
    }),
    { params: { id } }
  );
}

const grant = { success: true, remaining: 1, limit: 20, reset: Date.now() + 60_000, unavailable: false };

beforeEach(() => {
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_store_test");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  put.mockReset().mockImplementation(async (name: string) => ({ url: `https://blob.test/${name}` }));
  checkLimit.mockReset().mockResolvedValue(grant);
});
afterEach(() => vi.unstubAllEnvs());

describe("photos sent from the phone", () => {
  it.each([
    ["SVG", SVG, "image/svg+xml"],
    ["SVG that says it is a PNG", SVG, "image/png"],
    ["HTML", HTML, "text/html"],
    ["HTML that says it is a PNG", HTML, "image/png"]
  ])("refuses %s and stores nothing", async (_name, bytes, mediaType) => {
    expect((await submit({ bytes: PNG }, { bytes, mediaType })).status).toBe(415);
    expect(put).not.toHaveBeenCalled();
  });

  it("refuses an image over 4 MB and stores nothing", async () => {
    const bytes = Buffer.concat([PNG, Buffer.alloc(LIMIT)]);
    expect((await submit({ bytes, mediaType: "image/png" })).status).toBe(415);
    expect(put).not.toHaveBeenCalled();
  });

  it.each([
    ["image/png", "png", PNG],
    ["image/jpeg", "jpg", JPEG],
    ["image/webp", "webp", WEBP]
  ])("stores %s under the type found in the file, not the type sent", async (contentType, ext, bytes) => {
    expect((await submit({ bytes, mediaType: "text/html" })).status).toBe(200);
    const [name, stored, options] = put.mock.calls[0];
    expect(name).toMatch(new RegExp(`^capture/.+\\.${ext}$`));
    expect(stored).toEqual(bytes);
    expect(options.contentType).toBe(contentType);
  });

  it.each([
    [429, { ...grant, success: false, remaining: 0 }],
    [503, { ...grant, success: false, unavailable: true }]
  ])("answers %i when the limit refuses the caller, and stores nothing", async (status, limit) => {
    checkLimit.mockResolvedValue(limit);
    expect((await submit({ bytes: PNG })).status).toBe(status);
    expect(checkLimit).toHaveBeenCalledWith("publish", expect.stringMatching(/^ip:/));
    expect(put).not.toHaveBeenCalled();
  });
});

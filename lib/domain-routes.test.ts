import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/verify-request", () => ({ getVerifiedUser: vi.fn() }));
import { getVerifiedUser } from "@/lib/auth/verify-request";
import { GET as status } from "@/app/api/domains/status/[domain]/route";
import { POST as attach } from "@/app/api/domains/attach/route";

const DB = "https://db.yiiya.test";
const fetchMock = vi.fn();
const json = (value: unknown, code = 200) =>
  new Response(JSON.stringify(value), { status: code, headers: { "Content-Type": "application/json" } });
const callsTo = (host: string) => fetchMock.mock.calls.filter(([url]) => new URL(String(url)).hostname === host);

/** Answers database calls from `rows` and Vercel calls from `vercel`. */
function serve(rows: { published_projects?: unknown[]; project_domains?: unknown[] }, vercel: () => Response) {
  fetchMock.mockImplementation(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.origin !== DB) return vercel();
    if (init?.method === "POST") return new Response(null, { status: 201 });
    if (init?.method === "DELETE") return new Response(null, { status: 204 });
    return json(rows[url.pathname.split("/").pop() as keyof typeof rows] ?? []);
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("WebSocket", class {}); // supabase-js will not start without one on Node 20
  vi.stubEnv("VERCEL_TOKEN", "vercel-token");
  vi.stubEnv("VERCEL_PROJECT_ID", "prj_1");
  vi.stubEnv("VERCEL_TEAM_ID", "");
  vi.stubEnv("YIIYA_DOMAIN_ATTACH", "on");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", DB);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
  vi.mocked(getVerifiedUser).mockResolvedValue({ userId: "owner-a", accessToken: "token-a" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/domains/status/[domain]", () => {
  const get = (domain: string) =>
    status(new NextRequest("https://yiiya.test/api/domains/status/x"), { params: { domain } });

  it("refuses a caller who is not signed in, without calling Vercel", async () => {
    vi.mocked(getVerifiedUser).mockResolvedValue(null);
    expect((await get("shop.example.com")).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["../../../v9/projects", "example.com/../../env", "example.com?teamId=x", "example", "a b.com", `${"a.".repeat(130)}com`])(
    "refuses %s as a hostname, without calling Vercel",
    async (domain) => {
      expect((await get(domain)).status).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it("answers 404 for a domain the caller does not own, without calling Vercel", async () => {
    serve({ project_domains: [] }, () => json({}));
    expect((await get("shop.example.com")).status).toBe(404);
    expect(callsTo("api.vercel.com")).toHaveLength(0);
    const [url, init] = callsTo("db.yiiya.test")[0];
    expect(String(url)).toContain("user_id=eq.owner-a");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer token-a");
  });

  it("gives the owner the status", async () => {
    serve({ project_domains: [{ domain: "shop.example.com" }] }, () => json({ verified: true, apexName: "example.com" }));
    const response = await get("Shop.Example.com");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ domain: "shop.example.com", verified: true });
    expect(String(callsTo("api.vercel.com")[0][0])).toBe("https://api.vercel.com/v9/projects/prj_1/domains/shop.example.com");
  });

  it("keeps Vercel's error text on the server", async () => {
    serve({ project_domains: [{ domain: "shop.example.com" }] }, () => json({ error: { message: "SECRET-DETAIL" } }, 403));
    const response = await get("shop.example.com");
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("SECRET-DETAIL");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain("SECRET-DETAIL");
  });
});

describe("POST /api/domains/attach", () => {
  const post = () =>
    attach(
      new NextRequest("https://yiiya.test/api/domains/attach", {
        method: "POST",
        headers: { "Content-Type": "application/json", authorization: "Bearer token-a" },
        body: JSON.stringify({ slug: "abcd1234", domain: "Shop.example.com" })
      })
    );

  it("is off unless someone turns it on", async () => {
    vi.stubEnv("YIIYA_DOMAIN_ATTACH", "");
    expect((await post()).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("records who owns the domain, so the status route can check it", async () => {
    serve({ published_projects: [{ user_id: "owner-a" }] }, () => json({ verified: false }));
    expect((await post()).status).toBe(200);
    const insert = callsTo("db.yiiya.test").find(([, init]) => init?.method === "POST");
    expect(String(insert?.[0])).toContain("/project_domains");
    expect(JSON.parse(insert?.[1].body)).toEqual({ domain: "shop.example.com", slug: "abcd1234", user_id: "owner-a" });
  });

  it("refuses a project that belongs to someone else", async () => {
    serve({ published_projects: [{ user_id: "owner-b" }] }, () => json({}));
    expect((await post()).status).toBe(403);
    expect(callsTo("api.vercel.com")).toHaveLength(0);
  });

  it("removes the record when Vercel refuses the domain", async () => {
    serve({ published_projects: [{ user_id: "owner-a" }] }, () => json({ error: { code: "domain_already_in_use" } }, 409));
    expect((await post()).status).toBe(409);
    expect(callsTo("db.yiiya.test").some(([, init]) => init?.method === "DELETE")).toBe(true);
  });

  it("removes the record when Vercel cannot be reached, so a retry can work", async () => {
    serve({ published_projects: [{ user_id: "owner-a" }] }, () => {
      throw new TypeError("fetch failed");
    });
    expect((await post()).status).toBe(502);
    expect(callsTo("db.yiiya.test").some(([, init]) => init?.method === "DELETE")).toBe(true);
  });
});

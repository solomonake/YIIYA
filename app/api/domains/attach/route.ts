/**
 * POST /api/domains/attach
 *
 * Attaches a custom domain to a published YIIYA project via the Vercel REST API.
 *
 *   Body: { slug: string, domain: string }
 *   Auth: Bearer (user JWT)
 *
 * Required env:
 *   VERCEL_TOKEN         — https://vercel.com/account/tokens
 *   VERCEL_PROJECT_ID    — the YIIYA project ID (settings page)
 *   VERCEL_TEAM_ID       — optional, only if your project is on a team
 *
 * Reference: https://vercel.com/docs/rest-api/endpoints/projects#add-a-domain-to-a-project
 *
 * After this call returns 200, the response includes `verification` records
 * the user must add to their DNS provider (TXT or A record). Polling
 * /api/domains/status/[domain] returns when DNS propagates.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedUser } from "@/lib/auth/verify-request";
import { normalizeHostname } from "@/lib/hostname";
import { serviceClient } from "@/lib/supabase-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  slug: z.string().min(1).max(120),
  domain: z.string().transform((raw, ctx) => {
    const host = normalizeHostname(raw);
    if (host) return host;
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalid domain" });
    return z.NEVER;
  })
});

export async function POST(req: NextRequest) {
  // Off by default. Before turning it on: limit how many domains a person can
  // add, let them remove one (also when the project is deleted), check they
  // control the domain before it blocks anyone else, and serve the project there.
  if (process.env.YIIYA_DOMAIN_ATTACH !== "on") {
    return NextResponse.json({ error: "not_available" }, { status: 404 });
  }
  const vercelToken = process.env.VERCEL_TOKEN;
  const projectId = process.env.VERCEL_PROJECT_ID;
  const teamId = process.env.VERCEL_TEAM_ID;
  if (!vercelToken || !projectId) {
    return NextResponse.json({ error: "vercel_unconfigured" }, { status: 503 });
  }
  const user = await getVerifiedUser(req);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const supabase = serviceClient();
  if (!supabase) return NextResponse.json({ error: "supabase_unconfigured" }, { status: 503 });

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (err) {
    return NextResponse.json({ error: "invalid_input", details: String(err) }, { status: 400 });
  }

  // Confirm the requester owns this slug.
  const { data: project } = await supabase
    .from("published_projects")
    .select("user_id")
    .eq("slug", body.slug)
    .maybeSingle();
  if (!project) return NextResponse.json({ error: "project_not_found" }, { status: 404 });
  if (project.user_id !== user.userId) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // Record the owner before asking Vercel, and undo it if Vercel refuses. The
  // other order could leave a live domain that nobody owns.
  const { error: claimError } = await supabase
    .from("project_domains")
    .insert({ domain: body.domain, slug: body.slug, user_id: user.userId });
  if (claimError) {
    const taken = claimError.code === "23505";
    if (!taken) console.error("[domains/attach] could not record the domain", claimError);
    return NextResponse.json(
      { error: taken ? "domain_already_attached" : "domain_not_recorded" },
      { status: taken ? 409 : 503 }
    );
  }

  // Call Vercel: add domain to project.
  const url = new URL(`https://api.vercel.com/v10/projects/${projectId}/domains`);
  if (teamId) url.searchParams.set("teamId", teamId);
  const vercelRes = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${vercelToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      name: body.domain,
      // Redirect www → root automatically.
      redirect: undefined,
      // Vercel proxies /p/[slug] under custom domains via project rewrites
      // that you configure in vercel.json — we don't add per-domain rewrites here.
      gitBranch: null
    })
  }).catch(() => null);
  const payload = await vercelRes?.json().catch(() => ({}));
  if (!vercelRes?.ok) {
    await supabase.from("project_domains").delete().eq("domain", body.domain);
    return NextResponse.json(
      { error: "vercel_error", message: payload?.error?.message ?? "unknown", code: payload?.error?.code },
      { status: vercelRes?.status ?? 502 }
    );
  }
  return NextResponse.json({
    ok: true,
    domain: body.domain,
    verification: payload?.verification ?? [],
    verified: payload?.verified ?? false
  });
}

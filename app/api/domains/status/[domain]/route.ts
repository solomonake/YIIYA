/**
 * GET /api/domains/status/[domain]
 *
 * Polls Vercel for domain verification + SSL status. Answers only the signed-in
 * user who attached the domain, because the call uses our own Vercel token.
 *
 * Reference: https://vercel.com/docs/rest-api/endpoints/projects#get-domain
 */
import { NextRequest, NextResponse } from "next/server";
import { getVerifiedUser } from "@/lib/auth/verify-request";
import { normalizeHostname } from "@/lib/hostname";
import { userScopedClient } from "@/lib/supabase-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function unavailable(detail: unknown) {
  console.error("[domains/status] lookup failed", detail);
  return NextResponse.json({ error: "Domain status is unavailable right now." }, { status: 502 });
}

export async function GET(req: NextRequest, { params }: { params: { domain: string } }) {
  const user = await getVerifiedUser(req);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const domain = normalizeHostname(params.domain);
  if (!domain) return NextResponse.json({ error: "invalid domain" }, { status: 400 });

  const token = process.env.VERCEL_TOKEN;
  const projectId = process.env.VERCEL_PROJECT_ID;
  const teamId = process.env.VERCEL_TEAM_ID;
  const supabase = userScopedClient(user.accessToken);
  if (!token || !projectId || !supabase) {
    return NextResponse.json({ error: "Custom domains are not set up." }, { status: 503 });
  }

  const { data: owned, error } = await supabase
    .from("project_domains")
    .select("domain")
    .eq("domain", domain)
    .eq("user_id", user.userId)
    .maybeSingle();
  if (error) return unavailable(error);
  // The same answer for "not yours" and "does not exist".
  if (!owned) return NextResponse.json({ error: "domain not found" }, { status: 404 });

  const url = new URL(`https://api.vercel.com/v9/projects/${projectId}/domains/${encodeURIComponent(domain)}`);
  if (teamId) url.searchParams.set("teamId", teamId);
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const payload = await res.json();
    if (!res.ok) return unavailable({ status: res.status, payload });
    return NextResponse.json({
      domain,
      verified: payload.verified === true,
      verification: payload.verification ?? [],
      apex: payload.apexName,
      ssl: payload.ssl ?? null
    });
  } catch (err) {
    return unavailable(err);
  }
}

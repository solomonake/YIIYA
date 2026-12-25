import { NextResponse, type NextRequest } from "next/server";
import { resolveGenerationIdentity } from "@/lib/security/generation-identity";
import { checkLimit, rateLimitHeaders } from "@/lib/security/rate-limit";

/**
 * Admission for routes that download a model on the caller's behalf, up to
 * 100 MB each. Returns the Response to send back, or null to carry on.
 */
export async function refuseArtifactRequest(request: NextRequest): Promise<Response | null> {
  const { identityKey } = await resolveGenerationIdentity(request);
  const limit = await checkLimit("artifact", identityKey);
  if (limit.unavailable) {
    return NextResponse.json({ error: "Model downloads are temporarily unavailable." }, { status: 503 });
  }
  if (!limit.success) {
    return NextResponse.json(
      { error: "Too many model downloads. Try again in a few minutes." },
      { status: 429, headers: rateLimitHeaders(limit) }
    );
  }
  return null;
}

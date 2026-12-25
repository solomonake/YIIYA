/**
 * Allowlist of hosts our server is willing to fetch 3D artifacts and
 * reference images from. Used by the GLB proxy and the export converter to
 * prevent SSRF: user-influenced URLs must resolve to a known provider host
 * before the server will fetch them.
 */

// Exact names only. Anyone can register a name under hf.space, fal.run or
// blob.vercel-storage.com, so a suffix rule there lets strangers in.
// This limits which servers we contact. It does not prove who made a file:
// huggingface.co and the fal.media hosts also serve other people's files, so
// every file is still checked after it is fetched.

// The Spaces the studio uses for generation and texture edits. Only these may
// receive a user's private HF credential.
const HF_SPACE_HOSTS = new Set([
  "tencent-hunyuan3d-2.hf.space",
  "trellis-community-trellis.hf.space",
  "microsoft-trellis-2.hf.space",
  "tencentarc-instantmesh.hf.space",
  "stabilityai-stable-fast-3d.hf.space",
  "horizonrobotics-embodiedgen-texture-gen.hf.space"
]);

const PROVIDER_HOSTS = new Set([
  "huggingface.co",
  "image.pollinations.ai", // studio reference photos
  "fal.media", // fal.ai output CDN
  "v2.fal.media",
  "v3.fal.media",
  "v3b.fal.media",
  "tripo-data.tripo3d.ai", // Tripo output CDN
  "tripo-data.rg1.data.tripo3d.com",
  "assets.meshy.ai" // Meshy output CDN
]);

export function isAllowedProviderUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return false;
  const host = url.hostname.toLowerCase();
  // Our own mirrored artifacts. next.config.mjs sets this from the store token.
  const ownBlobHost = process.env.YIIYA_BLOB_HOST;
  return HF_SPACE_HOSTS.has(host) || PROVIDER_HOSTS.has(host) || (Boolean(ownBlobHost) && host === ownBlobHost);
}

export function isAuthenticatedHfUrl(raw: string): boolean {
  return isAllowedProviderUrl(raw) && HF_SPACE_HOSTS.has(new URL(raw).hostname.toLowerCase());
}

/** Forward credentials only to the exact Spaces used by the studio. */
export function providerAuthHeaders(raw: string, userHfToken?: string): Record<string, string> {
  if (!isAuthenticatedHfUrl(raw)) return {};
  const token = userHfToken?.trim() || process.env.HUGGINGFACE_TOKEN;
  return token && !token.includes("your_") ? { Authorization: `Bearer ${token}` } : {};
}

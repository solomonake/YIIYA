import { isAllowedProviderUrl, providerAuthHeaders } from "@/lib/provider-hosts";
import { acceptGlbResponse } from "@/lib/scene/asset-acceptance";

export function isVercelBlobConfigured() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;

  return Boolean(
    token &&
      !token.includes("your_") &&
      !token.includes("YOUR_") &&
      token.trim().length > 8
  );
}

/** Vercel refuses request bodies over 4.5 MB, so real uploads stay below this. */
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export type CheckedImage = { bytes: Buffer; mime: string; ext: string };

/**
 * Decode raw base64 or a `data:` URL, and say what the bytes are. Returns null
 * for anything but a PNG, JPEG or WebP of up to 4 MB. The caller's own word for
 * the type is never used: an SVG or HTML file stored as one can run scripts.
 */
export function readImage(base64: string): CheckedImage | null {
  const payload = base64.startsWith("data:") ? base64.slice(base64.indexOf(",") + 1) : base64;
  if (payload.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) return null;
  const bytes = Buffer.from(payload, "base64");
  if (bytes.length > MAX_IMAGE_BYTES) return null;

  const head = bytes.toString("latin1", 0, 12);
  if (head.startsWith("\x89PNG\r\n\x1a\n")) return { bytes, mime: "image/png", ext: "png" };
  if (head.startsWith("\xff\xd8\xff")) return { bytes, mime: "image/jpeg", ext: "jpg" };
  if (/^RIFF[^]{4}WEBP/.test(head)) return { bytes, mime: "image/webp", ext: "webp" };
  return null;
}

/**
 * Store a checked image on Vercel Blob and return its public https URL. Returns
 * null when Blob isn't configured or the upload fails, so callers can degrade
 * rather than throw.
 */
export async function uploadImageToBlob(image: CheckedImage, prefix: string): Promise<string | null> {
  if (!isVercelBlobConfigured()) return null;
  try {
    const name = `${prefix}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${image.ext}`;
    const { put } = await import("@vercel/blob");
    const blob = await put(name, image.bytes, {
      access: "public",
      contentType: image.mime,
      addRandomSuffix: false
    });
    return blob.url;
  } catch {
    return null;
  }
}

/**
 * Download a GLB from a provider URL (typically an ephemeral HuggingFace
 * Space temp file) and re-host it on Vercel Blob so the URL persists past
 * the Space's tmpfs lifetime. Returns the durable URL, or the original on
 * any failure (so the caller can still try to serve the ephemeral URL).
 */
export async function mirrorGlbToBlob(
  sourceUrl: string,
  filename: string,
  userHfToken?: string
): Promise<{ url: string; mirrored: boolean; sizeBytes: number; error?: string }> {
  if (!isVercelBlobConfigured()) {
    return { url: sourceUrl, mirrored: false, sizeBytes: 0, error: "BLOB_READ_WRITE_TOKEN not set" };
  }
  if (sourceUrl.startsWith("/api/") || sourceUrl.startsWith("data:")) {
    return { url: sourceUrl, mirrored: false, sizeBytes: 0 };
  }
  if (!isAllowedProviderUrl(sourceUrl)) {
    return { url: sourceUrl, mirrored: false, sizeBytes: 0, error: "Source host not allowed" };
  }

  try {
    const res = await fetch(sourceUrl, {
      headers: providerAuthHeaders(sourceUrl, userHfToken),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(90_000)
    });
    if (!res.ok) {
      await res.body?.cancel();
      return { url: sourceUrl, mirrored: false, sizeBytes: 0, error: `Source HTTP ${res.status}` };
    }
    const { bytes } = await acceptGlbResponse(res);
    const buf = Buffer.from(bytes);

    const { put } = await import("@vercel/blob");
    const safeName = filename.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
    const stamped = `glb/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}.glb`;
    const blob = await put(stamped, buf, {
      access: "public",
      contentType: "model/gltf-binary",
      addRandomSuffix: false
    });

    return { url: blob.url, mirrored: true, sizeBytes: buf.byteLength };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { url: sourceUrl, mirrored: false, sizeBytes: 0, error: msg.slice(0, 160) };
  }
}

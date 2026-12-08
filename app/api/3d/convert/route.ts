import { createHash } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";

import { isAllowedProviderUrl, providerAuthHeaders } from "@/lib/provider-hosts";
import { glbToObj, glbToStl } from "@/lib/scene/mesh-export";
import { isVercelBlobConfigured } from "@/lib/vercel-blob";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_BYTES = 100 * 1024 * 1024;
const STREAM_CHUNK_BYTES = 64 * 1024;

/** Stream a Buffer as 64 KB chunks so Vercel Functions stream large GLBs without hitting the 4.5 MB buffered cap. */
function bufferToReadableStream(buf: Buffer): ReadableStream<Uint8Array> {
  const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  let offset = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.byteLength) {
        controller.close();
        return;
      }
      const end = Math.min(offset + STREAM_CHUNK_BYTES, bytes.byteLength);
      controller.enqueue(bytes.subarray(offset, end));
      offset = end;
    }
  });
}

async function putBlobAutoAccess(
  pathname: string,
  body: Buffer
): Promise<{ url: string; access: "private" | "public" }> {
  const { put } = await import("@vercel/blob");
  const baseOpts = {
    contentType: "model/gltf-binary",
    addRandomSuffix: false,
    allowOverwrite: true,
    multipart: body.byteLength > 10 * 1024 * 1024
  };
  // Try private first (matches yiiya-blob store access="private"); fall back to public
  // if the environment points at a public Blob store.
  try {
    const blob = await put(pathname, body, { ...baseOpts, access: "private" });
    return { url: blob.url, access: "private" };
  } catch (privateErr) {
    const msg = privateErr instanceof Error ? privateErr.message : String(privateErr);
    if (!/public/i.test(msg)) {
      try {
        const blob = await put(pathname, body, { ...baseOpts, access: "public" });
        return { url: blob.url, access: "public" };
      } catch {
        throw privateErr;
      }
    }
    const blob = await put(pathname, body, { ...baseOpts, access: "public" });
    return { url: blob.url, access: "public" };
  }
}

async function getCachedBlobStream(
  pathname: string
): Promise<{ stream: ReadableStream<Uint8Array>; size: number; url: string; access: "private" | "public" } | null> {
  const { get } = await import("@vercel/blob");
  for (const access of ["private", "public"] as const) {
    try {
      const res = await get(pathname, { access });
      if (res && res.statusCode === 200 && res.stream) {
        return {
          stream: res.stream as unknown as ReadableStream<Uint8Array>,
          size: res.blob.size,
          url: res.blob.url,
          access
        };
      }
    } catch {
      // Try next access mode or treat as cache miss.
    }
  }
  return null;
}

/**
 * Real format conversion for generated assets.
 *
 *   ?from=<glb url>&to=obj         → Wavefront OBJ (opens in Blender/Maya/etc.)
 *   ?from=<glb url>&to=stl         → binary STL (opens in slicers/CAD)
 *   ?from=<glb url>&to=glb         → passthrough download
 *   ?from=<glb url>&to=glb&ar=1    → AR-normalized GLB (y=0 grounded, <=100k tris, <=2048px JPEG/PNG)
 *   ?from=<glb url>&to=usdz        → 501 unless USDZ_CONVERTER_URL is configured
 *
 * The previous implementation returned GLB bytes with a renamed extension —
 * files that would not open anywhere. If a format can't genuinely be
 * produced, this route now says so instead of shipping a broken file.
 */
export async function GET(request: NextRequest) {
  const from = request.nextUrl.searchParams.get("from");
  const to = (request.nextUrl.searchParams.get("to") ?? "glb").toLowerCase();

  if (!from) {
    return NextResponse.json({ error: "Missing ?from= parameter" }, { status: 400 });
  }

  // SSRF guard: only our own /api artifacts or allowlisted provider hosts.
  const isOwnRoute = from.startsWith("/api/");
  if (!isOwnRoute && !isAllowedProviderUrl(from)) {
    return NextResponse.json({ error: "Source host not allowed" }, { status: 400 });
  }

  const sourceUrl = isOwnRoute ? `${request.nextUrl.origin}${from}` : from;
  const normalizeAr = (to === "glb" || to === "gltf") && request.nextUrl.searchParams.get("ar") === "1";
  const resolveJson = request.nextUrl.searchParams.get("resolve") === "1";
  const rawProfile = request.nextUrl.searchParams.get("profile")?.toLowerCase();
  const arProfile = rawProfile === "safe" ? "safe" : "high";
  const bakeParam = request.nextUrl.searchParams.get("bakeVertexColors");
  // Default to baking vertex colors on /api/3d/convert?ar=1 so iOS Quick Look
  // renders vertex-colored models (pass &bakeVertexColors=0 to keep raw COLOR_0).
  const bakeVertexColors = bakeParam !== "0";
  const rawTargetMeters = Number(request.nextUrl.searchParams.get("targetMeters") ?? "");
  const rawMaxTris = Number(request.nextUrl.searchParams.get("maxTriangles") ?? "");
  const rawMaxTex = Number(request.nextUrl.searchParams.get("maxTexturePx") ?? "");

  // Bump version when normalizer output format changes so stale cached blobs are bypassed.
  const arCacheKey = normalizeAr
    ? `ar-norm/v2-${createHash("sha256")
        .update(
          JSON.stringify({
            from,
            arProfile,
            bakeVertexColors,
            rawTargetMeters: Number.isFinite(rawTargetMeters) ? rawTargetMeters : null,
            rawMaxTris: Number.isFinite(rawMaxTris) ? rawMaxTris : null,
            rawMaxTex: Number.isFinite(rawMaxTex) ? rawMaxTex : null
          })
        )
        .digest("hex")
        .slice(0, 24)}.glb`
    : null;

  // Read-through Vercel Blob cache: serve cached normalized GLB without
  // re-downloading or re-normalizing large meshes (e.g. 81 MB Meshy-7 models).
  if (normalizeAr && arCacheKey && isVercelBlobConfigured()) {
    try {
      const { list } = await import("@vercel/blob");
      const found = await list({ prefix: arCacheKey, limit: 1 });
      const cached = found.blobs.find((b) => b.pathname === arCacheKey);
      if (cached) {
        const inlineUrl = new URL(request.url);
        inlineUrl.searchParams.delete("resolve");
        const isPublicBlob = cached.url.includes(".public.blob.vercel-storage.com");

        if (resolveJson) {
          return NextResponse.json(
            {
              url: isPublicBlob ? cached.url : inlineUrl.toString(),
              cached: true,
              arProfile,
              bytesAfter: cached.size
            },
            {
              status: 200,
              headers: {
                "Cache-Control": "public, max-age=300",
                "X-Yiiya-Cache": "HIT"
              }
            }
          );
        }

        if (isPublicBlob) {
          return new Response(null, {
            status: 307,
            headers: {
              Location: cached.url,
              "Cache-Control": "public, max-age=3600",
              "Access-Control-Allow-Origin": "*",
              "X-Yiiya-Ar-Normalized": "1",
              "X-Yiiya-Ar-Profile": arProfile,
              "X-Yiiya-Cache": "HIT"
            }
          });
        }

        // Private Blob store: stream directly from Vercel Blob to the client.
        const blobHit = await getCachedBlobStream(arCacheKey);
        if (blobHit) {
          return new Response(blobHit.stream, {
            status: 200,
            headers: {
              "Content-Type": "model/gltf-binary",
              "Content-Disposition": 'attachment; filename="model-ar.glb"',
              "Content-Length": String(blobHit.size),
              "Cache-Control": "public, max-age=3600",
              "Access-Control-Allow-Origin": "*",
              "X-Yiiya-Ar-Normalized": "1",
              "X-Yiiya-Ar-Profile": arProfile,
              "X-Yiiya-Cache": "HIT",
              "X-Yiiya-Bytes-After": String(blobHit.size)
            }
          });
        }
      }
    } catch {
      // Cache lookup failure is non-fatal; proceed to normalize.
    }
  }

  let glb: Buffer;
  try {
    const res = await fetch(sourceUrl, {
      headers: providerAuthHeaders(sourceUrl),
      signal: AbortSignal.timeout(60_000)
    });
    if (!res.ok) {
      return NextResponse.json({ error: `Source fetch failed: ${res.status}` }, { status: 502 });
    }
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > MAX_BYTES) {
      return NextResponse.json({ error: "Source too large" }, { status: 413 });
    }
    glb = Buffer.from(await res.arrayBuffer());
    if (glb.byteLength > MAX_BYTES) {
      return NextResponse.json({ error: "Source too large" }, { status: 413 });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "fetch failed";
    return NextResponse.json({ error: `Source fetch failed: ${msg}` }, { status: 502 });
  }

  try {
    if (to === "obj") {
      const { obj, triangles } = await glbToObj(new Uint8Array(glb));
      return fileResponse(Buffer.from(obj, "utf-8"), "model.obj", "model/obj", {
        "X-Yiiya-Triangles": String(triangles)
      });
    }

    if (to === "stl") {
      const { stl, triangles } = await glbToStl(new Uint8Array(glb));
      return fileResponse(stl, "model.stl", "model/stl", {
        "X-Yiiya-Triangles": String(triangles)
      });
    }

    if (to === "glb" || to === "gltf") {
      if (!normalizeAr) {
        return fileResponse(glb, "model.glb", "model/gltf-binary");
      }

      const { normalizeGlbForAr, ShapeChangeExceededError } = await import(
        "@/lib/scene/glb-optimizer"
      );

      let normalized;
      try {
        normalized = await normalizeGlbForAr(glb, {
          arProfile,
          bakeVertexColors,
          targetMaxMeters:
            Number.isFinite(rawTargetMeters) && rawTargetMeters > 0 && rawTargetMeters <= 50
              ? rawTargetMeters
              : undefined,
          maxTriangles:
            Number.isFinite(rawMaxTris) && rawMaxTris >= 1000 && rawMaxTris <= 2_500_000
              ? Math.floor(rawMaxTris)
              : undefined,
          maxTexturePx:
            Number.isFinite(rawMaxTex) && rawMaxTex >= 256 && rawMaxTex <= 4096
              ? Math.floor(rawMaxTex)
              : 2048
        });
      } catch (err) {
        if (err instanceof ShapeChangeExceededError) {
          return NextResponse.json(
            {
              error: "shape_change_exceeded",
              message: err.message,
              chamferRatio: err.chamferRatio,
              hausdorffRatio: err.hausdorffRatio,
              limit: err.maxShapeChangeRatio
            },
            { status: 422 }
          );
        }
        throw err;
      }

      const arHeaders: Record<string, string> = {
        "X-Yiiya-Ar-Normalized": "1",
        "X-Yiiya-Ar-Profile": normalized.arProfile,
        "X-Yiiya-Cache": "MISS",
        "X-Yiiya-Triangles-Before": String(normalized.trianglesBefore),
        "X-Yiiya-Triangles-After": String(normalized.trianglesAfter),
        "X-Yiiya-Bytes-Before": String(normalized.bytesBefore),
        "X-Yiiya-Bytes-After": String(normalized.bytesAfter),
        "X-Yiiya-Grounded": normalized.grounded ? "1" : "0",
        "X-Yiiya-Vertex-Colors-Baked": normalized.vertexColorsBaked ? "1" : "0",
        ...(normalized.shapeChangeChamferRatio !== null
          ? {
              "X-Yiiya-Shape-Change-Chamfer": normalized.shapeChangeChamferRatio.toFixed(6),
              "X-Yiiya-Shape-Change-Hausdorff": (
                normalized.shapeChangeHausdorffRatio ?? 0
              ).toFixed(6)
            }
          : {})
      };

      // Cache to Vercel Blob (private or public store) so repeat requests stream
      // straight from Blob without re-downloading or re-normalizing the source GLB.
      let publicBlobUrl: string | null = null;
      if (arCacheKey && isVercelBlobConfigured()) {
        try {
          const uploaded = await putBlobAutoAccess(arCacheKey, normalized.glb);
          if (uploaded.access === "public") {
            publicBlobUrl = uploaded.url;
          }
        } catch (blobErr) {
          console.warn(
            "[convert] Blob cache write skipped:",
            blobErr instanceof Error ? blobErr.message : String(blobErr)
          );
        }
      }

      if (resolveJson) {
        const inlineUrl = new URL(request.url);
        inlineUrl.searchParams.delete("resolve");
        return NextResponse.json(
          {
            url: publicBlobUrl ?? inlineUrl.toString(),
            cached: false,
            arProfile: normalized.arProfile,
            trianglesBefore: normalized.trianglesBefore,
            trianglesAfter: normalized.trianglesAfter,
            bytesBefore: normalized.bytesBefore,
            bytesAfter: normalized.bytesAfter,
            grounded: normalized.grounded,
            vertexColorsBaked: normalized.vertexColorsBaked,
            shapeChangeChamferRatio: normalized.shapeChangeChamferRatio,
            shapeChangeHausdorffRatio: normalized.shapeChangeHausdorffRatio
          },
          { status: 200, headers: arHeaders }
        );
      }

      if (publicBlobUrl) {
        return new Response(null, {
          status: 307,
          headers: {
            Location: publicBlobUrl,
            "Cache-Control": "public, max-age=3600",
            "Access-Control-Allow-Origin": "*",
            ...arHeaders
          }
        });
      }

      return streamFileResponse(normalized.glb, "model-ar.glb", "model/gltf-binary", arHeaders);
    }

    if (to === "usdz" || to === "usd") {
      const converter = process.env.USDZ_CONVERTER_URL;
      if (!converter) {
        return NextResponse.json(
          {
            error: "usdz_converter_not_configured",
            message:
              "USDZ conversion requires an external converter (set USDZ_CONVERTER_URL). Download the GLB instead — Blender and Reality Converter both import it."
          },
          { status: 501 }
        );
      }
      const { convertGlbToUsdz } = await import("@/lib/scene/usdz-export");
      const { usdz } = await convertGlbToUsdz(glb);
      return fileResponse(usdz, "model.usdz", "model/vnd.usdz+zip");
    }

    return NextResponse.json({ error: `Unsupported format: ${to}` }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Conversion failed";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}

function fileResponse(
  body: Buffer,
  filename: string,
  mime: string,
  extraHeaders: Record<string, string> = {}
) {
  return new Response(new Uint8Array(body), {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "public, max-age=3600",
      "Access-Control-Allow-Origin": "*",
      ...extraHeaders
    }
  });
}

function streamFileResponse(
  body: Buffer,
  filename: string,
  mime: string,
  extraHeaders: Record<string, string> = {}
) {
  return new Response(bufferToReadableStream(body), {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(body.byteLength),
      "Cache-Control": "public, max-age=3600",
      "Access-Control-Allow-Origin": "*",
      ...extraHeaders
    }
  });
}

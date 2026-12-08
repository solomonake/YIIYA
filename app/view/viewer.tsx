"use client";

/**
 * Public, shareable 3D viewer — the answer to "what do you do with the asset
 * after?". Every generated asset gets a URL you can text to anyone; they open
 * it and see the model orbiting in their browser, and on a phone they can tap
 * "View in your space" to drop it into AR. No account, no app, no backend
 * lookup — the durable GLB URL IS the share payload (?src=), so this page is
 * pure client + Google's <model-viewer> web component.
 */
import { Suspense, useEffect, useRef, useState, createElement } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { isAllowedProviderUrl } from "@/lib/provider-hosts";

// jsdelivr specifically — it's the CDN allowlisted in the app's script-src CSP
// (unpkg is not), so this is the one host model-viewer will actually load from.
const MODEL_VIEWER_SRC =
  "https://cdn.jsdelivr.net/npm/@google/model-viewer@3.5.0/dist/model-viewer.min.js";

function Viewer() {
  const params = useSearchParams();
  const rawSrc = params.get("src") ?? "";
  const name = (params.get("name") ?? "3D asset").slice(0, 80);
  const arNormalized = params.get("ar") === "1";
  const arProfile = params.get("profile")?.toLowerCase() === "safe" ? "safe" : "high";
  const bakeParam = params.get("bakeVertexColors");
  const targetMeters = params.get("targetMeters") ?? "";
  const [ready, setReady] = useState(false);
  const [origin, setOrigin] = useState("");
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const viewerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  // Load model-viewer as a module and only render the custom element once it's
  // actually defined — more reliable than next/script for ESM custom elements.
  useEffect(() => {
    let cancelled = false;
    const markReady = () => {
      if (!cancelled) setReady(true);
    };
    if (customElements.get("model-viewer")) {
      markReady();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-model-viewer]');
    if (!existing) {
      const s = document.createElement("script");
      s.type = "module";
      s.src = MODEL_VIEWER_SRC;
      s.dataset.modelViewer = "1";
      document.head.appendChild(s);
    }
    void customElements.whenDefined("model-viewer").then(markReady);
    return () => {
      cancelled = true;
    };
  }, []);

  // Only render models from hosts we actually serve — keeps this from becoming
  // an open "render any URL" viewer while still covering every real asset
  // (Vercel Blob, our proxy, and the known provider CDNs).
  const src = isAllowedProviderUrl(rawSrc) ? rawSrc : "";
  const normalizedQuery =
    src && origin
      ? `${origin}/api/3d/convert?from=${encodeURIComponent(src)}&to=glb&ar=1&profile=${arProfile}${
          bakeParam === "0" ? "&bakeVertexColors=0" : ""
        }${targetMeters ? `&targetMeters=${encodeURIComponent(targetMeters)}` : ""}`
      : "";
  const modelSrc = arNormalized ? normalizedQuery : src;

  const toggleHref = src
    ? `/view?src=${encodeURIComponent(src)}&name=${encodeURIComponent(name)}${
        arNormalized ? "" : `&ar=1&profile=${arProfile}`
      }${bakeParam === "0" ? "&bakeVertexColors=0" : ""}${
        targetMeters ? `&targetMeters=${encodeURIComponent(targetMeters)}` : ""
      }`
    : "";

  const safeHref = src
    ? `/view?src=${encodeURIComponent(src)}&name=${encodeURIComponent(name)}&ar=1&profile=safe${
        bakeParam === "0" ? "&bakeVertexColors=0" : ""
      }${targetMeters ? `&targetMeters=${encodeURIComponent(targetMeters)}` : ""}`
    : "";

  useEffect(() => {
    setLoadState("loading");
    setLoadError(null);
  }, [modelSrc]);

  useEffect(() => {
    const el = viewerRef.current;
    if (!el || !modelSrc) return;
    const onLoad = () => {
      setLoadState("loaded");
      setLoadError(null);
    };
    const onError = () => {
      setLoadState("error");
      // Fetch the failing URL once (same-origin) to surface the server's honest JSON error.
      if (arNormalized && modelSrc.startsWith(window.location.origin)) {
        void fetch(modelSrc, { method: "GET" })
          .then(async (res) => {
            if (res.ok) {
              setLoadError("Model downloaded, but the 3D viewer could not parse it.");
              return;
            }
            const text = await res.text().catch(() => "");
            try {
              const data = JSON.parse(text) as { message?: string; error?: string };
              setLoadError(`HTTP ${res.status}: ${data.message ?? data.error ?? "Conversion failed"}`);
            } catch {
              setLoadError(`HTTP ${res.status}: ${text.slice(0, 140) || "AR normalization failed"}`);
            }
          })
          .catch((err) => {
            setLoadError(err instanceof Error ? err.message : "Failed to load normalized GLB");
          });
      } else {
        setLoadError("Failed to load 3D model.");
      }
    };
    el.addEventListener("load", onLoad);
    el.addEventListener("error", onError);
    return () => {
      el.removeEventListener("load", onLoad);
      el.removeEventListener("error", onError);
    };
  }, [ready, modelSrc, arNormalized]);

  return (
    <div className="min-h-screen bg-[#050505] text-[#ededed] flex flex-col">
      <header className="px-5 py-3 flex items-center justify-between border-b border-zinc-900">
        <span className="text-[11px] font-mono tracking-[0.3em] text-zinc-500 uppercase">YIIYA</span>
        <Link
          href="/app"
          className="text-[10px] font-mono px-3 py-1.5 border border-[#EF9F27] text-[#EF9F27] hover:bg-[#EF9F27] hover:text-black transition-colors"
        >
          Make your own →
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 relative">
        {!src ? (
          <div className="text-center text-[11px] font-mono text-zinc-600 leading-6 max-w-sm">
            No model to show — this link is missing or points somewhere we don&apos;t serve.
            <br />
            <Link href="/app" className="text-[#EF9F27] hover:underline">
              Generate one in the studio →
            </Link>
          </div>
        ) : ready && modelSrc ? (
          <div className="w-full max-w-[900px] relative flex items-center justify-center">
            {createElement("model-viewer", {
              ref: viewerRef,
              src: modelSrc,
              alt: name,
              "camera-controls": true,
              "auto-rotate": true,
              "auto-rotate-delay": 0,
              "rotation-per-second": "20deg",
              ar: true,
              "ar-modes": "webxr scene-viewer quick-look",
              "shadow-intensity": "1",
              "environment-image": "neutral",
              "touch-action": "pan-y",
              style: {
                width: "100%",
                height: "min(78vh, 720px)",
                maxWidth: "900px",
                backgroundColor: "#050505"
              }
            })}
            {loadState === "loading" ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="px-3 py-1.5 bg-black/80 border border-zinc-800 text-[11px] font-mono text-zinc-400">
                  {arNormalized
                    ? `Normalizing (${arProfile} profile) and loading GLB…`
                    : "Loading 3D model…"}
                </span>
              </div>
            ) : null}
            {loadState === "error" ? (
              <div className="absolute inset-0 flex items-center justify-center p-4 bg-black/85">
                <div className="max-w-md text-center text-[11px] font-mono text-zinc-300 leading-6 border border-zinc-800 p-4 bg-[#0a0a0a]">
                  <p className="text-[#EF9F27] mb-1">Could not load model</p>
                  <p className="text-zinc-400 mb-3 break-words">
                    {loadError ?? "The AR conversion endpoint returned an error."}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {arNormalized && arProfile === "high" && safeHref ? (
                      <Link
                        href={safeHref}
                        className="px-2.5 py-1 border border-[#EF9F27] text-[#EF9F27] hover:bg-[#EF9F27] hover:text-black"
                      >
                        Try safe profile (100k / 10 MB)
                      </Link>
                    ) : null}
                    {toggleHref ? (
                      <Link
                        href={toggleHref}
                        className="px-2.5 py-1 border border-zinc-700 text-zinc-300 hover:border-zinc-500"
                      >
                        {arNormalized ? "Switch to raw GLB" : "Try AR-normalized GLB"}
                      </Link>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="text-[11px] font-mono text-zinc-700">
            {arNormalized ? "Normalizing model for AR…" : "Loading viewer…"}
          </div>
        )}
      </main>

      <footer className="px-5 py-3 flex flex-wrap items-center justify-center gap-3 border-t border-zinc-900">
        <span className="text-[10px] font-mono text-zinc-700">
          {name} · {arNormalized ? `AR-normalized (${arProfile})` : "raw GLB"} · built with{" "}
          <span className="text-zinc-500">YIIYA</span>
        </span>
        {toggleHref ? (
          <Link
            href={toggleHref}
            className="text-[10px] font-mono text-[#EF9F27] hover:underline"
          >
            {arNormalized ? "Switch to raw GLB" : "Try AR-normalized GLB"}
          </Link>
        ) : null}
      </footer>
    </div>
  );
}

export default function ViewerRoot() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#050505]" />}>
      <Viewer />
    </Suspense>
  );
}

import path from "node:path";
import { fileURLToPath } from "node:url";

let withSentryConfig = (config) => config;
try {
  const sentry = await import("@sentry/nextjs");
  withSentryConfig = sentry.withSentryConfig;
} catch { /* Sentry not installed or corrupted — run without it */ }

const dirname = path.dirname(fileURLToPath(import.meta.url));
const enableInstrumentation =
  process.env.NODE_ENV === "production" ||
  process.env.YIIYA_ENABLE_INSTRUMENTATION === "1";

// vercel_blob_rw_<store id>_<secret>. The store id is public: it is the first
// part of every file address. The secret is not used here.
const blobStoreId = (process.env.BLOB_READ_WRITE_TOKEN ?? "").match(/^vercel_blob_rw_([a-z0-9]+)_/i)?.[1];

const securityHeaders = [
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), xr-spatial-tracking=(self)" },
  {
    key: "Content-Security-Policy",
    // 'unsafe-eval' required by Three.js WASM shaders.
    // blob: required for Vercel Blob GLB streaming.
    // *.hf.space + *.tripo3d.ai = our 3D providers.
    // *.supabase.co = realtime + storage.
    // *.sentry.io = telemetry. plausible.io = analytics.
    // cdn.jsdelivr.net = MediaPipe Tasks Vision WASM runtime (on-device
    // capture segmentation); its worker loads glue JS from this CDN via
    // importScripts, which some browsers gate under script-src rather than
    // worker-src. connect-src already allows any https: origin, which
    // covers the model file fetch from storage.googleapis.com.
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://plausible.io https://*.sentry.io https://cdn.jsdelivr.net",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com https://*.fontsource.org",
      "img-src 'self' data: blob: https:",
      "media-src 'self' blob: https:",
      "worker-src 'self' blob:",
      "connect-src 'self' data: blob: https: wss://*.supabase.co https://*.hf.space https://*.tripo3d.ai https://api.openai.com https://generativelanguage.googleapis.com https://api.anthropic.com https://*.sentry.io https://plausible.io",
      "frame-src 'self' https://huggingface.co",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
      "upgrade-insecure-requests"
    ].join("; ")
  }
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Built into server and browser code, so /view can check it too.
  env: {
    YIIYA_BLOB_HOST: blobStoreId ? `${blobStoreId.toLowerCase()}.public.blob.vercel-storage.com` : ""
  },
  poweredByHeader: false,
  productionBrowserSourceMaps: true,
  experimental: {
    instrumentationHook: enableInstrumentation,
    outputFileTracingIncludes: {
      "/api/3d/*": ["./node_modules/draco3dgltf/draco_decoder_gltf.wasm"],
      "/api/interpret{,/**}": ["./node_modules/draco3dgltf/draco_decoder_gltf.wasm"]
    },
    serverComponentsExternalPackages: [
      "@gltf-transform/core",
      "draco3dgltf",
      "gltf-validator",
      "@gltf-transform/functions",
      "@opentelemetry/sdk-node",
      "@opentelemetry/api",
      "@opentelemetry/resources",
      "@opentelemetry/semantic-conventions",
      "@opentelemetry/exporter-trace-otlp-http"
    ]
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
      { protocol: "https", hostname: "*.hf.space" },
      { protocol: "https", hostname: "huggingface.co" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "*.tripo-data.cdn.bcebos.com" },
      { protocol: "https", hostname: "*.supabase.co" }
    ]
  },
  async redirects() {
    return [
      { source: "/studio", destination: "/app", permanent: true },
      { source: "/gallery", destination: "/library", permanent: true },
    ];
  },
  async rewrites() {
    return [
      { source: "/photo-studio", destination: "/photo-lab/index.html" },
      { source: "/photo-studio/mug", destination: "/photo-lab/mug-builder.html" },
      { source: "/research/mug", destination: "/photo-lab/mug/index.html" },
    ];
  },
  async headers() {
    return [
      // Next owns hashed production asset caching. Do not cache mutable dev
      // chunks as immutable, which can mix old client code with new server HTML.
      { source: "/:path*", headers: securityHeaders }
    ];
  },
  webpack(config) {
    config.resolve.alias = {
      ...(config.resolve.alias ?? {}),
      "three$": path.join(dirname, "node_modules/three/build/three.module.js")
    };
    config.module.rules.push({ test: /\.(glsl|vs|fs|vert|frag)$/, type: "asset/source" });
    return config;
  }
};

const sentryWebpackPluginOptions = {
  silent: !process.env.CI,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  reactComponentAnnotation: { enabled: true },
  hideSourceMaps: true,
  disableLogger: true,
  automaticVercelMonitors: true
};

export default process.env.SENTRY_DSN
  ? withSentryConfig(nextConfig, sentryWebpackPluginOptions)
  : nextConfig;

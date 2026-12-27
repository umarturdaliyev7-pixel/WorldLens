import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { totalmem } from "node:os";
import path from "node:path";

const isDev = process.env.NODE_ENV === "development";

// 'unsafe-eval' and blob workers are required by CesiumJS (WebAssembly and shader workers).
// Panoramax pictures live on dozens of community servers that come and go, hence images from any https address.
const google = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY);
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' 'unsafe-eval' blob:${google ? " https://maps.googleapis.com https://maps.gstatic.com" : ""}`,
  "worker-src 'self' blob:",
  `style-src 'self' 'unsafe-inline'${google ? " https://fonts.googleapis.com" : ""}`,
  `font-src 'self' data:${google ? " https://fonts.gstatic.com" : ""}`,
  // The address of the database is https in every real project; only a local test database needs to be named.
  `img-src 'self' data: blob: https: ${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}`.trim(),
  [
    "connect-src 'self' data: blob: https://*.wikipedia.org https://upload.wikimedia.org https://tiles.maps.eox.at https://gibs.earthdata.nasa.gov",
    "https://api.panoramax.xyz https://commons.wikimedia.org",
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_MAPILLARY_TOKEN && "https://graph.mapillary.com",
    google && "https://*.googleapis.com https://*.gstatic.com https://*.google.com",
    isDev && "ws:",
  ]
    .filter(Boolean)
    .join(" "),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@worldlens/shared"],
  // Machines with little memory run out of it when every core renders pages at once.
  experimental: totalmem() < 6e9 ? { cpus: 1 } : {},
  turbopack: {
    root: path.join(__dirname, "../.."),
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
      { source: "/cesium/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);

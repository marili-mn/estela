import path from "node:path";
import { fileURLToPath } from "node:url";

import { config as loadDotenv } from "dotenv";

const here = path.dirname(fileURLToPath(import.meta.url));

// Same connection seam as the other components: local secrets first, then the shared
// ../.env (copy ../.env.example to start). Nothing already set in the environment is overridden.
for (const file of [".env.local", "../off-chain/.env.local", "../.env"]) {
  loadDotenv({ path: path.join(here, file), override: false });
}

const isProduction = process.env.NODE_ENV === "production";

// Strict CSP in production. 'wasm-unsafe-eval' is needed by the Cardano libraries;
// inline scripts are Next.js's own hydration payload.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isProduction ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The dev badge sits over the bottom navigation on phones.
  devIndicators: false,
  // The off-chain library lives next to the app (and brings its own Mesh).
  turbopack: { root: path.join(here, "..") },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Legacy twin of frame-ancestors for old browsers.
          { key: "X-Frame-Options", value: "DENY" },
          // No other site can hold a handle to this window or embed its resources.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default nextConfig;

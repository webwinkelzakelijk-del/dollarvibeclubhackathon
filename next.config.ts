import type { NextConfig } from "next";

/**
 * SECURITY (lane S): anti-clickjacking for pages where a click changes something (OAuth consent,
 * owner console, curator queue, sign-in). NOT global: /embed/<slug> must stay frameable.
 */
const NO_FRAME = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      ...["/oauth/:path*", "/dashboard/:path*", "/admin/:path*", "/login", "/signup", "/me/:path*"].map((source) => ({ source, headers: NO_FRAME })),
    ];
  },
  // Native / WASM packages must not be bundled by the server compiler.
  serverExternalPackages: ["@electric-sql/pglite", "@resvg/resvg-js", "postgres", "pngjs"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

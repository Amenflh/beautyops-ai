import type { NextConfig } from "next";

// The browser only talks to this origin: /api is forwarded to FastAPI, so the session cookie stays first-party.
const API_URL = process.env.API_URL ?? "http://localhost:8010";

const nextConfig: NextConfig = {
  output: "standalone",
  compress: false, // keeps the copilot stream unbuffered
  devIndicators: false,
  experimental: { proxyTimeout: 180_000 },
  rewrites: async () => [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    },
  ],
  turbopack: { root: __dirname, rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } } },
};

export default nextConfig;

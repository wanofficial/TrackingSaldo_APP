import type { NextConfig } from "next";

// Local development proxies to Express; Vercel Services routes /api/* directly.
const apiUpstream = (process.env.API_UPSTREAM_URL ?? "http://localhost:4000/api").replace(/\/$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    if (process.env.VERCEL === "1") return [];

    return [
      {
        source: "/api/:path*",
        destination: `${apiUpstream}/:path*`,
      },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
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

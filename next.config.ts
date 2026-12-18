import type { NextConfig } from "next";

// Relay mode (Vercel): when the database is only reachable inside another host (Miabi),
// NOVA_BACKEND_URL points at the Nova server running there and every request is passed to it.
const relay = (process.env.NOVA_BACKEND_URL ?? "").trim().replace(/\/+$/, "");

const config: NextConfig = {
  // the database drivers stay plain Node modules (not bundled)
  serverExternalPackages: ["postgres", "@electric-sql/pglite"],
  // the migrations are read at start-up: ship them with every function
  outputFileTracingIncludes: { "/**": ["./drizzle/**/*"] },
  poweredByHeader: false,
  async rewrites() {
    return relay ? { beforeFiles: [{ source: "/:path*", destination: relay + "/:path*" }], afterFiles: [], fallback: [] } : [];
  },
  // a self-contained server (.next/standalone) for Docker hosts such as Miabi; Vercel ignores it
  output: "standalone",
};

export default config;

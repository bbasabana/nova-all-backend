import type { NextConfig } from "next";

const config: NextConfig = {
  // the database drivers stay plain Node modules (not bundled)
  serverExternalPackages: ["postgres", "@electric-sql/pglite"],
  // the migrations are read at start-up: ship them with every function
  outputFileTracingIncludes: { "/**": ["./drizzle/**/*"] },
  poweredByHeader: false,
  // a self-contained server (.next/standalone) for Docker hosts such as Miabi; Vercel ignores it
  output: "standalone",
};

export default config;

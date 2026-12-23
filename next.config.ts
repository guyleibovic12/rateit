import type { NextConfig } from "next";

// Only the screens are built by Next.js, as static files. The API (route.ts files)
// is built into the Worker, see cloudflare/worker.ts.
const nextConfig: NextConfig = {
  output: "export",
  pageExtensions: ["tsx"],
};

export default nextConfig;

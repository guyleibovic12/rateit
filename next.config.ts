import type { NextConfig } from "next";

// Two separate applications are built from this folder, on the same data:
//   npm run build        the app: page.tsx, layout.tsx, route.ts
//   npm run build:admin  the manager's app: page.admin.tsx, layout.admin.tsx, route.admin.ts
// Neither contains the screens or the API of the other.
const admin = process.env.SITE === "admin";

const nextConfig: NextConfig = {
  output: "standalone",
  distDir: admin ? ".next-admin" : ".next",
  pageExtensions: admin ? ["admin.tsx", "admin.ts"] : ["tsx", "ts"],
  typescript: { tsconfigPath: admin ? "tsconfig.admin.json" : "tsconfig.json" },
  env: { SITE: admin ? "admin" : "app" },
  experimental: {
    agentUpgrade: "security",
  },
};

export default nextConfig;

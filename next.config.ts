import type { NextConfig } from "next";

// Two separate applications are built from this folder:
//   npm run build:app    the app, into out/: page.tsx, layout.tsx
//   npm run build:admin  the manager's app, into out-admin/: page.admin.tsx, layout.admin.tsx
// Next.js builds only the screens, as static files. The API (route files) is built
// into the Worker, see cloudflare/worker.ts.
const admin = process.env.SITE === "admin";

const nextConfig: NextConfig = {
  output: "export",
  distDir: admin ? "out-admin" : ".next", // with "export", another name is where the files are written
  pageExtensions: admin ? ["admin.tsx"] : ["tsx"],
};

export default nextConfig;

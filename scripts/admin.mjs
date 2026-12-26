// Runs Next.js for the manager's application: node scripts/admin.mjs <dev|build|start> [options]
// (A script, because "SITE=admin next build" does not work on Windows.)
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const run = spawnSync(process.execPath, [next, ...process.argv.slice(2)], { stdio: "inherit", env: { ...process.env, SITE: "admin" } });
process.exit(run.status ?? 1);

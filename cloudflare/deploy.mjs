// npm run deploy: builds, uploads, and on the first time creates the admin code.
import { execFileSync } from "node:child_process";
import { randomInt } from "node:crypto";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const cli = path.join(root, "node_modules/wrangler/bin/wrangler.js");
const wrangler = (args, options) => execFileSync(process.execPath, [cli, ...args], { cwd: root, encoding: "utf8", ...options });

try {
  wrangler(["deploy"], { stdio: "inherit" });
  const secrets = JSON.parse(wrangler(["secret", "list", "--format", "json"], { stdio: ["ignore", "pipe", "inherit"] }));
  if (!secrets.some((s) => s.name === "ADMIN_CODE")) {
    const letters = "abcdefghjkmnpqrstuvwxyz23456789";
    const code = Array.from({ length: 12 }, () => letters[randomInt(letters.length)]).join("");
    wrangler(["secret", "put", "ADMIN_CODE"], { input: code, stdio: ["pipe", "ignore", "inherit"] });
    console.log(`\nThe code for /admin is: ${code}\nWrite it down, it is not shown again. To change it: npx wrangler secret put ADMIN_CODE`);
  }
} catch (e) {
  process.exit(e.status || 1);
}

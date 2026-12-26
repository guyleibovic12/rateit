import { headers } from "next/headers";

/**
 * True for a request that came through the manager's application. Each Worker
 * writes this header itself (cloudflare/site.ts), over whatever the browser
 * sent, so a request cannot turn one into the other.
 */
export const isAdminSite = async () => (await headers()).get("x-site") === "admin";

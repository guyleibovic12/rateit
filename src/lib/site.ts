import { headers } from "next/headers";

/**
 * The same code serves two sites on the same data: the app, and the manager's
 * site. Each Worker writes this header itself (cloudflare/site.ts), over
 * whatever the browser sent, so a request cannot turn one into the other.
 */
export const isAdminSite = async () => (await headers()).get("x-site") === "admin";

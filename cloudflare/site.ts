// What both Workers do with a request: screens come from the static files, and
// /api goes to the one Durable Object that holds the data.
import { screenOn } from "@/lib/site-pages";

export interface Env {
  APP: { getByName(name: string): { fetch(req: Request): Promise<Response> } };
  ASSETS: { fetch(req: Request): Promise<Response> };
}

export async function serve(req: Request, env: Env, site: "app" | "admin"): Promise<Response> {
  const { pathname } = new URL(req.url);
  if (pathname.startsWith("/api/")) {
    const marked = new Request(req);
    marked.headers.set("x-site", site);
    return env.APP.getByName("rateit").fetch(marked);
  }
  const screen = screenOn(site === "admin", pathname);
  if (screen === "toAdmin") return Response.redirect(new URL("/admin", req.url).href, 307);
  const page = await env.ASSETS.fetch(screen === "missing" ? new Request(new URL("/not-here", req.url)) : req);
  if (site === "app") return page;
  const res = new Response(page.body, page);
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

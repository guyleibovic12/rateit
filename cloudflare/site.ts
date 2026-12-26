// What both Workers do with a request. Each has its own screens, as static files
// that Cloudflare serves by itself. /api goes to the one Durable Object that holds the data.
export interface Env {
  APP: { getByName(name: string): { fetch(req: Request): Promise<Response> } };
  ASSETS: { fetch(req: Request): Promise<Response> };
}

export async function serve(req: Request, env: Env, site: "app" | "admin"): Promise<Response> {
  if (!new URL(req.url).pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
  const marked = new Request(req);
  marked.headers.set("x-site", site);
  return env.APP.getByName("rateit").fetch(marked);
}

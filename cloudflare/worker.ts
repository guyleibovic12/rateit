// The app's Worker. The screens are static files that Cloudflare serves by itself.
// /api runs inside one Durable Object, which also holds the database and the photos,
// so there is nothing else to set up. The manager's application is admin.ts.
import { DurableObject } from "cloudflare:workers";
import { openDb } from "@/lib/db";
import { runWithRequest } from "./next-headers";
import { adminRoutes, appRoutes } from "./routes.gen";
import { serve, type Env } from "./site";

const json = (status: number, error: string) => Response.json({ error }, { status });

export class RateItApp extends DurableObject {
  constructor(ctx: DurableObject["ctx"], env: unknown) {
    super(ctx, env);
    openDb(ctx.storage);
  }

  async fetch(req: Request): Promise<Response> {
    const { pathname } = new URL(req.url);
    // Written by the Worker the request came through (site.ts). Each application has only its own API.
    const routes = req.headers.get("x-site") === "admin" ? adminRoutes : appRoutes;
    for (const { pattern, handlers } of routes) {
      const match = pattern.exec(pathname);
      if (!match) continue;
      const handler = handlers[req.method];
      if (!handler) return json(405, "פעולה לא נתמכת");
      const params = Object.fromEntries(Object.entries(match.groups ?? {}).map(([k, v]) => [k, decodeURIComponent(v)]));
      return runWithRequest(req, () => handler(req, { params: Promise.resolve(params) }));
    }
    return json(404, "לא נמצא");
  }
}

const worker = { fetch: (req: Request, env: Env) => serve(req, env, "app") };
export default worker;

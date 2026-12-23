// Stands in for "next/headers": the cookies and headers of the request being handled.
import { AsyncLocalStorage } from "node:async_hooks";

interface Context {
  headers: Headers;
  cookies: Map<string, string>;
  set: string[];
}
const current = new AsyncLocalStorage<Context>();

export async function runWithRequest(req: Request, handle: () => Promise<Response>): Promise<Response> {
  const headers = new Headers(req.headers);
  headers.set("x-forwarded-proto", new URL(req.url).protocol.slice(0, -1));
  const cookies = new Map(
    (headers.get("cookie") ?? "").split(";").flatMap((pair) => {
      const at = pair.indexOf("=");
      return at < 0 ? [] : [[pair.slice(0, at).trim(), pair.slice(at + 1).trim()] as const];
    })
  );
  const context: Context = { headers, cookies, set: [] };
  const res = await current.run(context, handle);
  if (!context.set.length) return res;
  const out = new Response(res.body, res);
  for (const c of context.set) out.headers.append("Set-Cookie", c);
  return out;
}

export const headers = async () => current.getStore()!.headers;

interface Options {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: string;
  path?: string;
  maxAge?: number;
}
export async function cookies() {
  const c = current.getStore()!;
  const write = (name: string, value: string, o: Options) => {
    c.set = c.set.filter((s) => !s.startsWith(`${name}=`));
    c.set.push(
      [`${name}=${value}`, `Path=${o.path ?? "/"}`, `Max-Age=${o.maxAge ?? 0}`, `SameSite=${o.sameSite ?? "lax"}`, o.httpOnly && "HttpOnly", o.secure && "Secure"]
        .filter(Boolean)
        .join("; ")
    );
  };
  return {
    get: (name: string) => (c.cookies.has(name) ? { name, value: c.cookies.get(name)! } : undefined),
    set: (name: string, value: string, options: Options = {}) => {
      c.cookies.set(name, value);
      write(name, value, options);
    },
    delete: (name: string) => {
      c.cookies.delete(name);
      write(name, "", {});
    },
  };
}

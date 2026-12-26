import { NextResponse, type NextRequest } from "next/server";
import { isAdminSite } from "@/lib/site";
import { screenOn } from "@/lib/site-pages";

/** Keeps each site to its own screens. The API checks for itself, in requireAdmin. */
export async function proxy(req: NextRequest) {
  const adminSite = await isAdminSite();
  const screen = screenOn(adminSite, req.nextUrl.pathname);
  if (screen === "toAdmin") return NextResponse.redirect(new URL("/admin", req.url));
  const res = screen === "missing" ? NextResponse.rewrite(new URL("/not-here", req.url)) : NextResponse.next();
  if (adminSite) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export const config = { matcher: ["/", "/admin/:path*", "/rate/:path*", "/shop/:path*"] };

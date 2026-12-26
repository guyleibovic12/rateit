/** Which screens each site has. The manager's site opens on /admin and has no user screens. */
export function screenOn(adminSite: boolean, pathname: string): "show" | "missing" | "toAdmin" {
  const under = (base: string) => new RegExp(`^${base}([/.]|$)`).test(pathname);
  if (!adminSite) return under("/admin") ? "missing" : "show";
  if (pathname === "/") return "toAdmin";
  return under("/rate") || under("/shop") ? "missing" : "show";
}

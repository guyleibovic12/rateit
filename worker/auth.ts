import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import type { User } from "../src/lib/types";

export interface Env {
  DB: D1Database;
  IMAGES: R2Bucket;
  ADMIN_USERNAMES?: string;
}

export type AppContext = Context<{ Bindings: Env }>;

const SESSION_COOKIE = "rateit_session";

export function fail(status: 400 | 401 | 403 | 404 | 413, message: string): never {
  throw new HTTPException(status, { message });
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export async function loginOrCreateUser(env: Env, rawName: string): Promise<User> {
  const name = rawName.trim();
  const id = crypto.randomUUID();

  if (!name) {
    const user = await env.DB.prepare(
      `INSERT INTO users (id, name, name_key, role, is_anonymous) VALUES (?, ?, NULL, 'rater', 1) RETURNING *`
    )
      .bind(id, `אנונימי-${id.slice(0, 4)}`)
      .first<User>();
    return user!;
  }

  const nameKey = normalizeName(name);
  const admins = (env.ADMIN_USERNAMES || "").split(",").map(normalizeName).filter(Boolean);
  const role = admins.includes(nameKey) ? "admin" : "rater";

  const user = await env.DB.prepare(
    `INSERT INTO users (id, name, name_key, role, is_anonymous) VALUES (?, ?, ?, ?, 0)
     ON CONFLICT(name_key) WHERE name_key IS NOT NULL
     DO UPDATE SET last_seen_at = datetime('now'), role = excluded.role
     RETURNING *`
  )
    .bind(id, name, nameKey, role)
    .first<User>();
  return user!;
}

export function setSession(c: AppContext, userId: string) {
  setCookie(c, SESSION_COOKIE, userId, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export function clearSession(c: AppContext) {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

export async function getCurrentUser(c: AppContext): Promise<User | null> {
  const id = getCookie(c, SESSION_COOKIE);
  if (!id) return null;
  return c.env.DB.prepare(`SELECT * FROM users WHERE id = ?`).bind(id).first<User>();
}

export async function requireUser(c: AppContext): Promise<User> {
  return (await getCurrentUser(c)) ?? fail(401, "לא מחובר");
}

export async function requireAdmin(c: AppContext): Promise<User> {
  const user = await requireUser(c);
  if (user.role !== "admin") fail(403, "אין הרשאת מנהל");
  return user;
}

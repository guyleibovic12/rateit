import { cookies, headers } from "next/headers";
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import type { Store, User } from "./types";

const COOKIE = "papaya_session";
const LEGACY_COOKIE = "rateit_session"; // held the raw user id
const USER_TTL_DAYS = 180;
const STORE_TTL_DAYS = 14;

export type Session = { user: User; store?: undefined } | { store: Store; user?: undefined };

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export const normalizeName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export function isAdminName(name: string): boolean {
  const key = normalizeName(name);
  return !!key && (process.env.ADMIN_USERNAMES || "").split(",").map(normalizeName).includes(key);
}

const getUser = (id: string) =>
  db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as User | undefined;

export function findOrCreateUser(rawName: string): User {
  const name = rawName.trim();
  const id = randomUUID();
  if (!name) {
    db.prepare(
      `INSERT INTO users (id, name, name_key, role, is_anonymous) VALUES (?, ?, NULL, 'rater', 1)`
    ).run(id, `אנונימי-${id.slice(0, 4)}`);
    return getUser(id)!;
  }
  db.prepare(
    `INSERT INTO users (id, name, name_key, role) VALUES (?, ?, ?, ?)
     ON CONFLICT(name_key) WHERE name_key IS NOT NULL
     DO UPDATE SET role = excluded.role, last_seen_at = datetime('now')`
  ).run(id, name, normalizeName(name), isAdminName(name) ? "admin" : "rater");
  return db.prepare(`SELECT * FROM users WHERE name_key = ?`).get(normalizeName(name)) as User;
}

// ── codes ──

export function hashCode(code: string) {
  const salt = randomBytes(16).toString("hex");
  return { salt, hash: scryptSync(code, salt, 32).toString("hex") };
}
export function verifyCode(code: string, salt: string, hash: string) {
  return timingSafeEqual(scryptSync(code, salt, 32), Buffer.from(hash, "hex"));
}
export const sameSecret = (a: string, b: string) =>
  timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));

// ── brute-force protection: 8 wrong codes lock that name/store for 15 minutes ──

type Attempt = { count: number; until: number };
export async function attemptKey(target: string) {
  return `${target}:${(await headers()).get("cf-connecting-ip") || "local"}`;
}
const currentAttempt = (key: string) => {
  const a = db.prepare(`SELECT count, until FROM login_attempts WHERE key = ?`).get(key) as
    | Attempt
    | undefined;
  return a && a.until > Date.now() ? a : undefined;
};
export const isLocked = (key: string) => (currentAttempt(key)?.count ?? 0) >= 8;
export function recordFailure(key: string) {
  const a = currentAttempt(key);
  db.prepare(
    `INSERT INTO login_attempts (key, count, until) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET count = excluded.count, until = excluded.until`
  ).run(key, (a?.count ?? 0) + 1, a?.until ?? Date.now() + 15 * 60_000);
}
export const clearFailures = (key: string) =>
  db.prepare(`DELETE FROM login_attempts WHERE key = ?`).run(key);

// ── sessions ──

export async function startSession(who: { userId: string } | { storeId: string }) {
  const token = randomBytes(32).toString("hex");
  const isStore = "storeId" in who;
  const maxAge = (isStore ? STORE_TTL_DAYS : USER_TTL_DAYS) * 86400;
  db.prepare(`DELETE FROM sessions WHERE expires < ?`).run(Date.now());
  db.prepare(`INSERT INTO sessions (token_hash, user_id, store_id, expires) VALUES (?, ?, ?, ?)`).run(
    sha(token),
    isStore ? null : who.userId,
    isStore ? who.storeId : null,
    Date.now() + maxAge * 1000
  );
  const h = await headers();
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge,
    secure: h.get("x-forwarded-proto") === "https",
  });
  jar.delete(LEGACY_COOKIE);
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(sha(token));
  jar.delete(COOKIE);
  jar.delete(LEGACY_COOKIE);
}

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) {
    // Raters who signed in before the upgrade keep their progress. Never honoured for admins.
    const legacy = jar.get(LEGACY_COOKIE)?.value;
    const user = legacy ? getUser(legacy) : undefined;
    return user?.role === "rater" ? { user } : null;
  }
  const row = db
    .prepare(`SELECT user_id, store_id FROM sessions WHERE token_hash = ? AND expires > ?`)
    .get(sha(token), Date.now()) as { user_id: string | null; store_id: string | null } | undefined;
  if (row?.user_id) {
    const user = getUser(row.user_id);
    return user ? { user } : null;
  }
  if (row?.store_id) {
    const store = db
      .prepare(`SELECT id, name, active FROM stores WHERE id = ? AND active = 1`)
      .get(row.store_id) as Store | undefined;
    return store ? { store } : null;
  }
  return null;
}

import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "./auth";
import type { Store, User } from "./types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra?: Record<string, unknown>
  ) {
    super(message);
  }
}

export const bad = (message: string) => new ApiError(400, message);

/** Anyone who signed in by name. */
export async function requireUser(): Promise<User> {
  const s = await getSession();
  if (!s) throw new ApiError(401, "יש להתחבר מחדש");
  if (!s.user) throw new ApiError(403, "אין הרשאה");
  return s.user;
}

/** Only on the manager's site. On the app these addresses do not exist. */
export async function requireAdmin(): Promise<void> {
  if (!(await getSession())?.admin) throw new ApiError(404, "לא נמצא");
  // With no sign-in, a page on some other site must not be able to act through a manager's browser.
  const from = (await headers()).get("sec-fetch-site");
  if (from === "cross-site" || from === "same-site") throw new ApiError(403, "אין הרשאה");
}

/** The store being ordered for, and the person ordering when they signed in by name. */
export async function requireStore(): Promise<{ store: Store; user: User | null }> {
  const s = await getSession();
  if (!s) throw new ApiError(401, "יש להתחבר מחדש");
  if (!s.store) throw new ApiError(403, "יש לבחור סניף");
  return { store: s.store, user: s.user };
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") throw bad("בקשה לא תקינה");
  return body as T;
}

/** Wraps a route handler so every thrown error becomes a JSON response. */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
  return async (...args: A): Promise<Response> => {
    try {
      const out = await fn(...args);
      return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
    } catch (err) {
      return handleApiError(err);
    }
  };
}

export function handleApiError(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status });
  }
  console.error(err);
  return NextResponse.json({ error: "שגיאת שרת" }, { status: 500 });
}

export function slugFilename(original: string): string {
  const ext = original.includes(".") ? original.split(".").pop() : "jpg";
  const safeExt = (ext || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${crypto.randomUUID()}.${safeExt || "jpg"}`;
}

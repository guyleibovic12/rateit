"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { Role, Season, SessionInfo } from "./types";

export class RequestError extends Error {
  constructor(
    message: string,
    public status: number,
    public data: Record<string, unknown>
  ) {
    super(message);
  }
}

/** JSON request. Every failure, a non-JSON proxy page included, becomes a readable Hebrew error. */
export async function api<T = Record<string, unknown>>(
  path: string,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" = "GET",
  body?: unknown
): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(path, {
    method,
    headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new RequestError("אין חיבור לשרת", 0, {});
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    const fallback = res.status === 413 ? "הקובץ גדול מדי" : `השרת החזיר שגיאה (${res.status})`;
    throw new RequestError(data?.error || fallback, res.status, data ?? {});
  }
  return data as T;
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : "משהו השתבש");

export function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(
    () =>
      api<T>(path).then(
        (d) => {
          setData(d);
          setError("");
        },
        (e) => setError(errorText(e))
      ),
    [path]
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, setData, error, reload };
}

export const homeFor = (role: Role) =>
  role === "admin" ? "/admin" : role === "store" ? "/shop" : "/rate";

/** The signed-in identity. Anyone without one of the given roles is sent to their own screen. */
export function useSession(allowed?: Role[]) {
  const router = useRouter();
  const { data, error } = useLoad<{ session: SessionInfo | null; season: Season }>("/api/auth/me");
  const role = data?.session?.role;
  const ok = !allowed || (!!role && allowed.includes(role));
  useEffect(() => {
    if (data && !ok) router.replace(role ? homeFor(role) : "/");
  }, [data, ok, role, router]);
  return { session: ok ? (data?.session ?? null) : null, season: data?.season ?? null, ready: !!data && ok, error };
}

export async function logout() {
  await api("/api/auth/logout", "POST");
  // A full load on purpose: nothing the previous person saw stays in memory.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.href = "/";
}

/** "דגם אחד" for one, "5 דגמים" otherwise. */
export const many = (n: number, one: string, plural: string) => (n === 1 ? one : `${num(n)} ${plural}`);
export const num = (n: number) => n.toLocaleString("he-IL");
export const fmtDateTime = (t: number | string) =>
  new Date(typeof t === "string" ? t.replace(" ", "T") + "Z" : t).toLocaleString("he-IL", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Jerusalem",
  });
export const fmtDay = (ymd: string) => ymd.split("-").reverse().join(".");

export const unique = (values: (string | null)[]) =>
  [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, "he"));

export const matches = (query: string, ...values: (string | null)[]) => {
  const q = query.trim().toLowerCase();
  return !q || values.some((v) => v?.toLowerCase().includes(q));
};

/** Map.groupBy, for the older tablets that do not have it. */
export function groupBy<T, K>(list: T[], key: (item: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const item of list) {
    const k = key(item);
    const group = out.get(k);
    if (group) group.push(item);
    else out.set(k, [item]);
  }
  return out;
}

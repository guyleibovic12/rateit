import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { getCurrentUser } from "@/lib/auth";
import { db as sqlite } from "@/lib/db";
import { d1 } from "@/lib/order/d1";
import {
  catalogItems,
  imageCodeOf,
  linkPhotosToModels,
  photoFilenameFor,
  photoIndex,
  ratingStatsBySku,
  registerPhoto,
} from "@/lib/order/catalog";
import { isCentralCode, isParentSku } from "@/lib/order/item-codes";
import {
  archivePath,
  assembleParts,
  discardParts,
  photoPath,
  removeArchive,
  writeArchive,
  writePart,
  writePhoto,
} from "@/lib/order/storage";

// Franchise ordering API (merged from papaya-franchise-orders-2027).
// Stores sign in with a store code and receive a session token; admins use the
// main RateIt login (ADMIN_USERNAMES). Everything is stored in the shared SQLite file.

export const dynamic = "force-dynamic";

const enc = new TextEncoder();
const cookie = "order_session";
const TTL = 1000 * 60 * 60 * 24 * 14;
const MAX = 5 * 1024 * 1024; // chunk size for uploads; larger files go in parts
const mime: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  bmp: "image/bmp",
};
const ext = (s: string) => s.split(".").pop()?.toLowerCase() || "";
const j = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
const fail = (message: string, status = 400) => j({ error: message }, status);
const now = () => Date.now();
const random = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (x) => x.toString(16).padStart(2, "0")).join("");

async function hash(s: string, salt: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(s), "PBKDF2", false, ["deriveBits"]);
  const b = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", iterations: 100000, salt: enc.encode(salt) },
    k,
    256
  );
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
}
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let c = 0;
  for (let i = 0; i < a.length; i++) c |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return c === 0;
}
async function tokenHash(s: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))), (x) =>
    x.toString(16).padStart(2, "0")
  ).join("");
}
const db = () => d1(sqlite);

// Product payload sent by the admin catalog import (validated before use).
type ProductIn = {
  code: string;
  model?: string;
  description?: string;
  family: string;
  gender?: string;
  sizes?: string;
  pairs: number;
  series?: string;
  skus: unknown[];
};

function getSessionToken(req: Request) {
  const header = req.headers.get("x-order-session");
  const fromCookie = req.headers
    .get("cookie")
    ?.split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
  const t = header || fromCookie;
  return t && /^[a-f0-9]{48}$/.test(t) ? t : null;
}

/** Admin = signed in to RateIt as an admin. Store = valid store token for an active store. */
async function session(req: Request) {
  const user = await getCurrentUser();
  if (user?.role === "admin") return { role: "admin" as const, store: undefined };
  const raw = getSessionToken(req);
  if (!raw) return null;
  const h = await tokenHash(raw);
  const row = await db()
    .prepare("SELECT * FROM store_sessions WHERE token = ? AND expires > ?")
    .bind(h, now())
    .first<{ store_id: string }>();
  if (!row) return null;
  const store = await db()
    .prepare("SELECT id, name, active FROM stores WHERE id = ?")
    .bind(row.store_id)
    .first<{ id: string; name: string; active: number }>();
  if (!store?.active) return null;
  return { role: "store" as const, store, tokenHash: h };
}

async function storeSignIn(store: { id: string; name: string }) {
  const t = random();
  await db()
    .prepare("INSERT INTO store_sessions (token, store_id, expires) VALUES (?, ?, ?)")
    .bind(await tokenHash(t), store.id, now() + TTL)
    .run();
  return j({ role: "store", store, sessionToken: t }, 200, {
    "Set-Cookie": `${cookie}=${t}; Path=/; Max-Age=${TTL / 1000}; HttpOnly; SameSite=Lax`,
  });
}

// Accept bounded JSON/base64 payloads (the browser sends chunks as JSON) or raw bytes.
async function binaryPart(req: Request, max = MAX): Promise<Uint8Array> {
  if ((req.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
    const b = (await req.json()) as { data?: unknown };
    if (typeof b?.data !== "string" || b.data.length > Math.ceil(max / 3) * 4)
      throw Error("גודל מקטע חורג מהמותר");
    let decoded: string;
    try {
      decoded = atob(b.data);
    } catch {
      throw Error("מקטע העלאה לא תקין");
    }
    if (decoded.length > max) throw Error("גודל מקטע חורג מהמותר");
    const bytes = new Uint8Array(decoded.length);
    for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
    return bytes;
  }
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.byteLength > max) throw Error("גודל מקטע חורג מהמותר");
  return bytes;
}

function upsertOrderProduct(p: ProductIn) {
  const sku = String(p.code);
  const values = [
    String(p.model || sku),
    String(p.description || ""),
    String(p.family),
    String(p.gender || "לא צוין"),
    String(p.sizes || ""),
    p.pairs,
    String(p.series || ""),
    JSON.stringify(p.skus.filter((s) => !isParentSku(s, sku))),
  ];
  const existing = sqlite.prepare("SELECT id FROM models WHERE sku = ?").get(sku) as
    | { id: string }
    | undefined;
  if (existing) {
    sqlite
      .prepare(
        "UPDATE models SET name = ?, description = ?, family = ?, gender = ?, sizes = ?, pairs = ?, series = ?, skus = ? WHERE id = ?"
      )
      .run(...values, existing.id);
  } else {
    sqlite
      .prepare(
        "INSERT INTO models (id, sku, name, description, family, gender, sizes, pairs, series, skus) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      )
      .run(randomUUID(), sku, ...values);
  }
}

async function run(req: Request) {
  const u = new URL(req.url);
  const path = u.pathname.slice("/api/order/".length);
  const m = req.method;
  if (m !== "GET" && req.headers.get("origin") && req.headers.get("origin") !== u.origin)
    return fail("מקור בקשה לא מורשה", 403);

  if (path === "stores" && m === "GET") {
    const r = await db().prepare("SELECT id, name FROM stores WHERE active = 1 ORDER BY name").all();
    return j(r.results);
  }

  if (path === "login" && m === "POST") {
    const b = (await req.json()) as { role?: string; storeId?: unknown; code?: unknown };
    if (b.role === "admin") return fail("כניסת מנהל נעשית דרך מסך הכניסה הראשי של RateIt", 403);
    const storeId = String(b.storeId || "");
    const ip = req.headers.get("cf-connecting-ip") || "unknown";
    const attemptKey = "login:" + storeId + ":" + ip;
    const att = await db()
      .prepare("SELECT * FROM login_attempts WHERE key = ?")
      .bind(attemptKey)
      .first<{ count: number; until: number }>();
    if (att && att.until > now() && att.count >= 8)
      return fail("יותר מדי ניסיונות. נסה שוב בעוד 15 דקות.", 429);
    if (typeof b.code !== "string" || b.code.length > 200) return fail("קוד לא תקין", 401);

    const st = await db()
      .prepare("SELECT * FROM stores WHERE id = ? AND active = 1")
      .bind(storeId)
      .first<{ id: string; name: string; salt: string; hash: string }>();
    const ok = !!st && same(await hash(b.code, st.salt), st.hash);
    if (!ok) {
      const count = att && att.until > now() ? att.count + 1 : 1;
      await db()
        .prepare(
          "INSERT INTO login_attempts (key, count, until) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET count = excluded.count, until = excluded.until"
        )
        .bind(attemptKey, count, att && att.until > now() ? att.until : now() + 900000)
        .run();
      return fail("קוד הכניסה אינו נכון", 401);
    }
    await db().prepare("DELETE FROM login_attempts WHERE key = ?").bind(attemptKey).run();
    return storeSignIn({ id: st.id, name: st.name });
  }

  const s = await session(req);
  if (path === "session")
    return j(
      s
        ? { role: s.role, store: s.role === "store" ? s.store : undefined, sessionToken: s.role === "store" ? getSessionToken(req) : null }
        : { role: null }
    );
  if (path === "logout" && m === "POST") {
    if (s?.role === "store")
      await db().prepare("DELETE FROM store_sessions WHERE token = ?").bind(s.tokenHash).run();
    return j({}, 200, { "Set-Cookie": `${cookie}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax` });
  }

  if (!s) return fail("יש להתחבר מחדש", 401);

  if (path === "catalog" && m === "GET") return j(catalogItems());

  if (path === "image" && m === "GET") {
    const code = u.searchParams.get("code") || "";
    const filename = photoFilenameFor(code, photoIndex());
    if (!filename) return fail("תמונה לא נמצאה", 404);
    let data: Buffer;
    try {
      data = await fs.readFile(photoPath(filename));
    } catch {
      return fail("תמונה לא נמצאה", 404);
    }
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": mime[ext(filename)] || "application/octet-stream",
        "Cache-Control": "private, max-age=120",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (s.role === "store") {
    if (path === "order" && m === "GET") {
      const d = await db()
        .prepare("SELECT choices FROM drafts WHERE store_id = ?")
        .bind(s.store!.id)
        .first<{ choices: string }>();
      const o = await db()
        .prepare("SELECT lines, updated FROM orders WHERE store_id = ?")
        .bind(s.store!.id)
        .first<{ lines: string; updated: number }>();
      const lines: { code: string; qty: number }[] = o ? JSON.parse(o.lines) : [];
      const choices = d
        ? JSON.parse(d.choices)
        : o
          ? Object.fromEntries(catalogItems().map((p) => [p.code, lines.find((x) => x.code === p.code)?.qty || 0]))
          : {};
      return j({ choices, submitted: !!o, updated: o?.updated, hasDraft: !!d });
    }
    if ((path === "draft" || path === "order") && m === "POST") {
      const b = (await req.json()) as { choices?: unknown };
      if (!b.choices || typeof b.choices !== "object" || Array.isArray(b.choices))
        return fail("הזמנה לא תקינה");
      const choicesIn = b.choices as Record<string, unknown>;
      const products = catalogItems();
      const choices: Record<string, number> = {};
      for (const p of products) {
        const q = choicesIn[p.code];
        if (q !== undefined) {
          if (!Number.isInteger(q) || (q as number) < 0 || (q as number) > 999) return fail("כמות לא תקינה");
          choices[p.code] = q as number;
        }
      }
      if (path === "draft") {
        await db()
          .prepare(
            "INSERT INTO drafts (store_id, choices, updated) VALUES (?, ?, ?) ON CONFLICT(store_id) DO UPDATE SET choices = excluded.choices, updated = excluded.updated"
          )
          .bind(s.store!.id, JSON.stringify(choices), now())
          .run();
        return j({});
      }
      if (!products.length) return fail("הקטלוג עדיין ריק");
      if (Object.keys(choices).length !== products.length) return fail("יש להחליט לגבי כל דגם-צבע");
      const lines = products
        .filter((p) => choices[p.code] > 0)
        .map((p) => ({
          code: p.code,
          description: p.description,
          family: p.family,
          gender: p.gender,
          sizes: p.sizes,
          pairs: p.pairs,
          qty: choices[p.code],
        }));
      const updated = now();
      await db().batch([
        db()
          .prepare(
            "INSERT INTO orders (store_id, store_name, lines, updated) VALUES (?, ?, ?, ?) ON CONFLICT(store_id) DO UPDATE SET store_name = excluded.store_name, lines = excluded.lines, updated = excluded.updated"
          )
          .bind(s.store!.id, s.store!.name, JSON.stringify(lines), updated),
        db().prepare("DELETE FROM drafts WHERE store_id = ?").bind(s.store!.id),
      ]);
      return j({ lines, updated });
    }
    return fail("אין הרשאה", 403);
  }

  // ── admin ──
  if (s.role !== "admin") return fail("אין הרשאה", 403);

  if (path === "admin/stores" && m === "GET")
    return j((await db().prepare("SELECT id, name, active FROM stores ORDER BY name").all()).results);

  if (path === "admin/stores" && m === "POST") {
    const b = (await req.json()) as { id?: string; name?: string; code?: string; active?: boolean };
    const name = String(b.name || "").trim();
    const code = String(b.code || "");
    if (!name || name.length > 150) return fail("יש להזין שם חנות תקין");
    const id = String(b.id || random());
    const existing = await db()
      .prepare("SELECT * FROM stores WHERE id = ?")
      .bind(id)
      .first<{ salt: string; hash: string }>();
    if ((!existing || code) && code.length < 4) return fail("קוד חנות חייב לכלול לפחות 4 תווים");
    if (code.length > 100) return fail("קוד ארוך מדי");
    const salt = code ? random() : existing!.salt;
    const h = code ? await hash(code, salt) : existing!.hash;
    await db()
      .prepare(
        "INSERT INTO stores (id, name, salt, hash, active) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, salt = excluded.salt, hash = excluded.hash, active = excluded.active"
      )
      .bind(id, name, salt, h, b.active === false ? 0 : 1)
      .run();
    if (code || b.active === false)
      await db().prepare("DELETE FROM store_sessions WHERE store_id = ?").bind(id).run();
    return j({ id });
  }

  if (path === "admin/catalog" && m === "POST") {
    const b = (await req.json()) as { products?: ProductIn[] };
    if (!Array.isArray(b.products) || b.products.length > 100)
      return fail("יש לשלוח עד 100 דגם-צבע בכל בקשה");
    const rows: ProductIn[] = [];
    let skipped = 0;
    for (const p of b.products) {
      if (isCentralCode(p.code)) {
        skipped++;
        continue;
      }
      if (
        !p.code ||
        !p.family ||
        !Number.isInteger(p.pairs) ||
        p.pairs < 1 ||
        p.pairs > 10000 ||
        !Array.isArray(p.skus) ||
        String(p.code).length > 200
      )
        return fail("נתוני דגם-צבע לא תקינים");
      rows.push(p);
    }
    if (rows.length) sqlite.transaction(() => rows.forEach(upsertOrderProduct))();
    linkPhotosToModels();
    return j({ count: rows.length, skipped });
  }

  // Removing from the order catalog keeps the model and its ratings: only ordering is switched off.
  if (path === "admin/product/delete" && m === "POST") {
    const b = (await req.json()) as { code?: string };
    sqlite.prepare("UPDATE models SET pairs = NULL WHERE sku = ?").run(String(b.code));
    return j({});
  }

  if (path === "admin/photos" && m === "GET")
    return j(
      (
        await db()
          .prepare(
            "SELECT code, original_name AS name, COALESCE(updated, 0) AS updated FROM images WHERE code IS NOT NULL ORDER BY code"
          )
          .all()
      ).results
    );

  if (path === "admin/orders" && m === "GET") {
    const stats = ratingStatsBySku();
    const rows = (await db().prepare("SELECT * FROM orders ORDER BY updated DESC").all()).results as {
      lines: string;
    }[];
    return j(
      rows.map((x) => ({
        ...x,
        lines: (JSON.parse(x.lines) as { code: string }[]).map((l) => ({
          ...l,
          rating: stats.get(l.code) ?? { count: 0, avg: null },
        })),
      }))
    );
  }

  if (path === "admin/photo" && m === "POST") {
    const name = u.searchParams.get("name") || "";
    const type = mime[ext(name)];
    if (!type || !req.body || !imageCodeOf(name)) return fail("קובץ תמונה לא תקין");
    const data = await binaryPart(req);
    const filename = `${randomUUID()}.${ext(name)}`;
    await writePhoto(filename, data);
    return j({ code: await registerPhoto(name, filename) });
  }

  if (path === "admin/upload/start" && m === "POST") {
    const b = (await req.json()) as { name?: string; size?: unknown };
    const name = String(b.name || "");
    const size = Number(b.size);
    const kind = ext(name) === "zip" ? "zip" : "image";
    if (!Number.isSafeInteger(size) || size <= MAX || size > MAX * 10000 || (!mime[ext(name)] && kind !== "zip"))
      return fail("סוג או גודל קובץ לא תקין");
    const id = random();
    const target = kind === "zip" ? id : `${randomUUID()}.${ext(name)}`;
    await db()
      .prepare("INSERT INTO upload_sessions (id, target, name, size, kind, created) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, target, name, size, kind, now())
      .run();
    return j({ id, chunkSize: MAX });
  }

  if (path.startsWith("admin/upload/") && m === "POST") {
    const id = u.searchParams.get("id") || "";
    const up = await db()
      .prepare("SELECT * FROM upload_sessions WHERE id = ?")
      .bind(id)
      .first<{ target: string; name: string; size: number; kind: string }>();
    if (!up) return fail("העלאה לא נמצאה", 404);
    const count = Math.ceil(up.size / MAX);

    if (path.endsWith("/part")) {
      const part = Number(u.searchParams.get("part"));
      if (!Number.isInteger(part) || part < 1 || part > count) return fail("מקטע לא תקין");
      const data = await binaryPart(req);
      if (data.byteLength !== Math.min(MAX, up.size - (part - 1) * MAX)) return fail("גודל מקטע שגוי");
      await writePart(id, part, data);
      return j({ partNumber: part, etag: "part-" + part });
    }

    if (path.endsWith("/abort")) {
      await discardParts(id);
      await db().prepare("DELETE FROM upload_sessions WHERE id = ?").bind(id).run();
      return j({});
    }

    if (path.endsWith("/complete")) {
      const b = (await req.json()) as { parts?: { partNumber: number; etag: unknown }[] };
      const parts = b.parts;
      if (
        !Array.isArray(parts) ||
        parts.length !== count ||
        parts.some((p, i) => p.partNumber !== i + 1 || typeof p.etag !== "string")
      )
        return fail("מקטעים חסרים");
      if (up.kind === "image") await assembleParts(id, count, photoPath(up.target));
      else await assembleParts(id, count, archivePath(id));
      await db().prepare("DELETE FROM upload_sessions WHERE id = ?").bind(id).run();
      if (up.kind === "image") return j({ code: await registerPhoto(up.name, up.target) });
      return j({ archive: id });
    }
  }

  if (path === "admin/archive/delete" && m === "POST") {
    const b = (await req.json()) as { id?: string };
    if (!/^[0-9a-f]{48}$/.test(String(b.id))) return fail("מזהה לא תקין");
    await removeArchive(String(b.id));
    return j({});
  }

  if (path === "admin/archive/small" && m === "POST") {
    const data = await binaryPart(req);
    const id = random();
    await writeArchive(id, data);
    return j({ archive: id });
  }

  return fail("הפעולה לא נמצאה", 404);
}

async function handle(req: Request) {
  try {
    return await run(req);
  } catch (e) {
    console.error(e);
    return fail("הפעולה נכשלה: " + ((e as Error)?.message || "שגיאה בלתי צפויה"), 500);
  }
}

export const GET = handle;
export const POST = handle;

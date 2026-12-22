import { randomUUID } from "node:crypto";
import { bad, readJson, requireAdmin, route } from "@/lib/api-utils";
import { hashCode } from "@/lib/auth";
import { db } from "@/lib/db";

export const GET = route(async () => {
  await requireAdmin();
  return {
    stores: db
      .prepare(
        `SELECT s.id, s.name, s.active, o.submitted_at AS submittedAt
           FROM stores s LEFT JOIN store_orders o ON o.store_id = s.id ORDER BY s.name`
      )
      .all(),
  };
});

/** Create a store, or update one when `id` is given. A blank code keeps the current one. */
export const POST = route(async (req: Request) => {
  await requireAdmin();
  const b = await readJson<{ id?: string; name?: string; code?: string; active?: boolean }>(req);
  const name = String(b.name ?? "").trim();
  const code = String(b.code ?? "");
  if (!name || name.length > 150) throw bad("יש להזין שם חנות");
  if ((!b.id || code) && (code.length < 4 || code.length > 100)) throw bad("קוד כניסה: לפחות 4 תווים");
  if (db.prepare(`SELECT 1 FROM stores WHERE name = ? AND id != ?`).get(name, b.id ?? ""))
    throw bad("כבר קיימת חנות בשם הזה");
  const active = b.active === false ? 0 : 1;

  if (!b.id) {
    const { salt, hash } = hashCode(code);
    const id = randomUUID();
    db.prepare(`INSERT INTO stores (id, name, salt, hash, active) VALUES (?, ?, ?, ?, ?)`).run(id, name, salt, hash, active);
    return { id };
  }
  if (!db.prepare(`UPDATE stores SET name = ?, active = ? WHERE id = ?`).run(name, active, b.id).changes)
    throw bad("החנות לא נמצאה");
  if (code) {
    const { salt, hash } = hashCode(code);
    db.prepare(`UPDATE stores SET salt = ?, hash = ? WHERE id = ?`).run(salt, hash, b.id);
  }
  if (code || !active) db.prepare(`DELETE FROM sessions WHERE store_id = ?`).run(b.id);
  return { id: b.id };
});

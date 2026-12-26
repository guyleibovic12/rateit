import { randomUUID } from "node:crypto";
import { bad, readJson, requireUser, route } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { shoeKey } from "@/lib/item-codes";
import { isLevel } from "@/lib/levels";
import { requireRatingOpen, VISIBLE } from "@/lib/season";

/** When each of my ratings was given. The scores themselves come with /api/models. */
export const GET = route(async () => {
  const user = await requireUser();
  return {
    ratings: db
      .prepare(`SELECT model_id AS modelId, updated_at FROM ratings WHERE user_id = ? ORDER BY updated_at DESC`)
      .all(user.id),
  };
});

/** The rated item together with its other size ranges, which always share its rating. */
function sameShoe(id: string): string[] {
  type Ref = { id: string; sku: string | null };
  const me = db.prepare(`SELECT id, sku FROM models WHERE id = ?`).get(id) as Ref | undefined;
  if (!me?.sku) return me ? [me.id] : [];
  const start = me.sku.slice(0, 6); // the model number
  const close = db.prepare(`SELECT id, sku FROM models WHERE sku != '' AND sku >= ? AND sku < ?`).all(start, start + "\uffff") as Ref[];
  return close.filter((m) => shoeKey(m) === shoeKey(me)).map((m) => m.id);
}

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  requireRatingOpen();
  const { modelId, score } = await readJson(req);
  if (!isLevel(score)) throw bad("ציון חייב להיות בין 1 ל-4");
  const id = String(modelId || "");
  if (!db.prepare(`SELECT m.id FROM models m WHERE m.id = ? AND ${VISIBLE}`).get(id)) throw bad("דגם לא נמצא");
  const save = db.prepare(
    `INSERT INTO ratings (id, user_id, model_id, score) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, model_id) DO UPDATE SET score = excluded.score, updated_at = datetime('now')`
  );
  db.transaction(() => {
    for (const m of sameShoe(id)) save.run(randomUUID(), user.id, m, score);
  })();
});

export const DELETE = route(async (req: Request) => {
  const user = await requireUser();
  requireRatingOpen();
  const id = String((await readJson(req)).modelId || "");
  if (!id) throw bad("חובה לציין דגם");
  const remove = db.prepare(`DELETE FROM ratings WHERE user_id = ? AND model_id = ?`);
  db.transaction(() => {
    for (const m of sameShoe(id)) remove.run(user.id, m);
  })();
});

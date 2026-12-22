import { bad, readJson, requireAdmin, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { isLevel } from "@/lib/levels";
import { getSeason } from "@/lib/season";

/** Everything the buyer needs: each item, who voted what, and what was decided. */
export const GET = route(async () => {
  await requireAdmin();
  const images = imagesByModel();
  const items = db
    .prepare(
      `SELECT m.id, m.sku, m.name, m.brand, m.category, m.gender, m.pairs, m.decision_level, m.rec_cartons,
              (SELECT COALESCE(SUM(cartons), 0) FROM order_items o WHERE o.model_id = m.id) AS ordered
         FROM models m WHERE m.active = 1 ORDER BY m.category, m.sku, m.name`
    )
    .all() as { id: string }[];
  const votes = db
    .prepare(
      `SELECT r.model_id AS modelId, r.user_id AS userId, r.score, r.updated_at AS at
         FROM ratings r JOIN models m ON m.id = r.model_id WHERE m.active = 1`
    )
    .all();
  const raters = db
    .prepare(
      `SELECT u.id, u.name, u.is_anonymous AS anonymous FROM users u
        WHERE EXISTS (SELECT 1 FROM ratings r WHERE r.user_id = u.id) ORDER BY u.is_anonymous, u.name`
    )
    .all();
  return { items: items.map((i) => ({ ...i, image: images.get(i.id)?.[0] ?? null })), votes, raters };
});

/** Set or clear decisions, one or many at a time. */
export const PUT = route(async (req: Request) => {
  await requireAdmin();
  const { changes } = await readJson<{
    changes?: { id: string; level: number | null; cartons?: number | null }[];
  }>(req);
  if (!Array.isArray(changes) || !changes.length || changes.length > 5000) throw bad("בקשה לא תקינה");
  const defaults = getSeason().cartons;
  const set = db.prepare(`UPDATE models SET decision_level = ?, rec_cartons = ? WHERE id = ?`);
  db.transaction(() => {
    for (const c of changes) {
      if (c.level !== null && !isLevel(c.level)) throw bad("החלטה לא תקינה");
      let cartons: number | null = null;
      if (c.level !== null && c.level >= 2) {
        cartons = c.cartons ?? defaults[c.level as 2 | 3 | 4];
        if (!Number.isInteger(cartons) || cartons < 1 || cartons > 99)
          throw bad("כמות מומלצת חייבת להיות בין 1 ל-99 קרטונים");
      }
      set.run(c.level, cartons, String(c.id));
    }
  })();
});

import { requireAdmin, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { shoeKey } from "@/lib/item-codes";
import { getSeason, ORDERABLE, VISIBLE } from "@/lib/season";

export const GET = route(async () => {
  await requireAdmin();
  const one = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  const images = imagesByModel();
  const active = db.prepare(`SELECT m.id, m.sku FROM models m WHERE ${VISIBLE}`).all() as { id: string; sku: string | null }[];
  const rated = db
    .prepare(`SELECT m.id, m.sku, r.user_id AS userId FROM ratings r JOIN models m ON m.id = r.model_id WHERE ${VISIBLE}`)
    .all() as { id: string; sku: string | null; userId: string }[];
  const bought = db
    .prepare(
      `SELECT COALESCE(SUM(o.cartons), 0) AS cartons, COALESCE(SUM(o.pairs), 0) AS pairs
         FROM (SELECT model_id, SUM(cartons) AS cartons, SUM(cartons * pairs) AS pairs FROM order_items GROUP BY model_id) o
         JOIN models m ON m.id = o.model_id WHERE ${ORDERABLE}`
    )
    .get() as { cartons: number; pairs: number };
  return {
    season: getSeason(),
    counts: {
      items: active.length,
      withPhoto: active.filter((m) => images.has(m.id)).length,
      missingPairs: one(`SELECT COUNT(*) n FROM models m WHERE ${VISIBLE} AND m.pairs IS NULL`),
      unassignedPhotos: one(`SELECT COUNT(*) n FROM images WHERE model_id IS NULL`),
      raters: one(`SELECT COUNT(*) n FROM users u WHERE EXISTS (SELECT 1 FROM ratings r WHERE r.user_id = u.id)`),
      // Size ranges of one shoe are rated together, so they count once.
      shoes: new Set(active.map(shoeKey)).size,
      ratings: new Set(rated.map((r) => `${shoeKey(r)} ${r.userId}`)).size,
      ratedItems: new Set(rated.map(shoeKey)).size,
      stores: one(`SELECT COUNT(*) n FROM stores WHERE active = 1`),
      submitted: one(`SELECT COUNT(*) n FROM store_orders o JOIN stores s ON s.id = o.store_id WHERE s.active = 1`),
      ...bought,
    },
  };
});

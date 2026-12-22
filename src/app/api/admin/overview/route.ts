import { requireAdmin, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { getSeason, ORDERABLE, VISIBLE } from "@/lib/season";

export const GET = route(async () => {
  await requireAdmin();
  const one = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  const images = imagesByModel();
  const active = db.prepare(`SELECT m.id FROM models m WHERE ${VISIBLE}`).all() as { id: string }[];
  const bought = `FROM order_items o JOIN models m ON m.id = o.model_id WHERE ${ORDERABLE}`;
  return {
    season: getSeason(),
    counts: {
      items: active.length,
      withPhoto: active.filter((m) => images.has(m.id)).length,
      missingPairs: one(`SELECT COUNT(*) n FROM models m WHERE ${VISIBLE} AND m.pairs IS NULL`),
      unassignedPhotos: one(`SELECT COUNT(*) n FROM images WHERE model_id IS NULL`),
      raters: one(`SELECT COUNT(DISTINCT user_id) n FROM ratings`),
      ratings: one(`SELECT COUNT(*) n FROM ratings r JOIN models m ON m.id = r.model_id WHERE ${VISIBLE}`),
      ratedItems: one(`SELECT COUNT(DISTINCT r.model_id) n FROM ratings r JOIN models m ON m.id = r.model_id WHERE ${VISIBLE}`),
      stores: one(`SELECT COUNT(*) n FROM stores WHERE active = 1`),
      submitted: one(`SELECT COUNT(*) n FROM store_orders o JOIN stores s ON s.id = o.store_id WHERE s.active = 1`),
      cartons: one(`SELECT COALESCE(SUM(o.cartons), 0) n ${bought}`),
      pairs: one(`SELECT COALESCE(SUM(o.cartons * o.pairs), 0) n ${bought}`),
    },
  };
});

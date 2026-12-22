import { requireAdmin, route } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { getSeason, ORDERABLE } from "@/lib/season";

export const GET = route(async () => {
  await requireAdmin();
  const one = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  return {
    season: getSeason(),
    counts: {
      items: one(`SELECT COUNT(*) n FROM models WHERE active = 1`),
      withPhoto: one(`SELECT COUNT(*) n FROM models m WHERE active = 1 AND EXISTS (SELECT 1 FROM images i WHERE i.model_id = m.id)`),
      missingPairs: one(`SELECT COUNT(*) n FROM models WHERE active = 1 AND pairs IS NULL AND (decision_level IS NULL OR decision_level >= 2)`),
      unassignedPhotos: one(`SELECT COUNT(*) n FROM images WHERE model_id IS NULL`),
      raters: one(`SELECT COUNT(DISTINCT user_id) n FROM ratings`),
      ratings: one(`SELECT COUNT(*) n FROM ratings r JOIN models m ON m.id = r.model_id WHERE m.active = 1`),
      ratedItems: one(`SELECT COUNT(DISTINCT r.model_id) n FROM ratings r JOIN models m ON m.id = r.model_id WHERE m.active = 1`),
      undecided: one(`SELECT COUNT(*) n FROM models WHERE active = 1 AND decision_level IS NULL`),
      approved: one(`SELECT COUNT(*) n FROM models WHERE active = 1 AND decision_level >= 2`),
      rejected: one(`SELECT COUNT(*) n FROM models WHERE active = 1 AND decision_level = 1`),
      orderable: one(`SELECT COUNT(*) n FROM models m WHERE ${ORDERABLE}`),
      stores: one(`SELECT COUNT(*) n FROM stores WHERE active = 1`),
      submitted: one(`SELECT COUNT(*) n FROM store_orders o JOIN stores s ON s.id = o.store_id WHERE s.active = 1`),
      cartons: one(`SELECT COALESCE(SUM(o.cartons), 0) n FROM order_items o JOIN models m ON m.id = o.model_id WHERE ${ORDERABLE}`),
      pairs: one(`SELECT COALESCE(SUM(o.cartons * o.pairs), 0) n FROM order_items o JOIN models m ON m.id = o.model_id WHERE ${ORDERABLE}`),
    },
  };
});

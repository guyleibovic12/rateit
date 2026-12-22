import { requireAdmin, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { ORDERABLE } from "@/lib/season";

/** Sent orders. Lines of zero cartons are included: they are decisions too. */
export const GET = route(async () => {
  await requireAdmin();
  const images = imagesByModel();
  const stores = db
    .prepare(
      `SELECT s.id, s.name, s.active, o.submitted_at AS submittedAt, o.by_name AS byName,
              (SELECT COUNT(*) FROM draft_items d JOIN models m ON m.id = d.model_id
                WHERE d.store_id = s.id AND ${ORDERABLE}) AS drafted
         FROM stores s LEFT JOIN store_orders o ON o.store_id = s.id
        WHERE s.active = 1 OR o.store_id IS NOT NULL ORDER BY s.name`
    )
    .all();
  const lines = db
    .prepare(`SELECT store_id AS storeId, model_id AS modelId, cartons, pairs, score, suggested FROM order_items`)
    .all();
  const items = db
    .prepare(
      `SELECT m.id, m.sku, m.name, m.category, m.gender, (${ORDERABLE}) AS orderable,
              (SELECT AVG(score) FROM ratings r WHERE r.model_id = m.id) AS avg,
              (SELECT COUNT(*) FROM ratings r WHERE r.model_id = m.id) AS votes
         FROM models m
        WHERE (${ORDERABLE}) OR m.id IN (SELECT model_id FROM order_items)
        ORDER BY m.category, m.gender, m.sku`
    )
    .all() as { id: string }[];
  return { stores, lines, items: items.map((i) => ({ ...i, image: images.get(i.id)?.[0] ?? null })) };
});

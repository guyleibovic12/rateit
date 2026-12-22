import { requireAdmin, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { IN_FILTER } from "@/lib/season";

/** Every item in the current filter with who rated it what, and how much of it was ordered. */
export const GET = route(async () => {
  await requireAdmin();
  const images = imagesByModel();
  const items = db
    .prepare(
      `SELECT m.id, m.sku, m.name, m.brand, m.category, m.gender, m.active,
              (SELECT COALESCE(SUM(cartons), 0) FROM order_items o WHERE o.model_id = m.id) AS ordered
         FROM models m WHERE ${IN_FILTER} ORDER BY m.category, m.sku, m.name`
    )
    .all() as { id: string }[];
  const votes = db
    .prepare(`SELECT r.model_id AS modelId, r.user_id AS userId, r.score, r.updated_at AS at
                FROM ratings r JOIN models m ON m.id = r.model_id WHERE ${IN_FILTER}`)
    .all();
  const raters = db
    .prepare(
      `SELECT u.id, u.name, u.is_anonymous AS anonymous FROM users u
        WHERE EXISTS (SELECT 1 FROM ratings r WHERE r.user_id = u.id) ORDER BY u.is_anonymous, u.name`
    )
    .all();
  return { items: items.map((i) => ({ ...i, image: images.get(i.id)?.[0] ?? null })), votes, raters };
});

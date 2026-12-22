import { requireAdmin, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { db } from "@/lib/db";

/** Every item with who rated it what, and how much of it was ordered. */
export const GET = route(async () => {
  await requireAdmin();
  const images = imagesByModel();
  const items = db
    .prepare(
      `SELECT m.id, m.sku, m.name, m.brand, m.category, m.gender, m.active,
              (SELECT COALESCE(SUM(cartons), 0) FROM order_items o WHERE o.model_id = m.id) AS ordered
         FROM models m ORDER BY m.category, m.sku, m.name`
    )
    .all() as { id: string }[];
  const votes = db
    .prepare(`SELECT model_id AS modelId, user_id AS userId, score, updated_at AS at FROM ratings`)
    .all();
  const raters = db
    .prepare(
      `SELECT u.id, u.name, u.is_anonymous AS anonymous FROM users u
        WHERE EXISTS (SELECT 1 FROM ratings r WHERE r.user_id = u.id) ORDER BY u.is_anonymous, u.name`
    )
    .all();
  return { items: items.map((i) => ({ ...i, image: images.get(i.id)?.[0] ?? null })), votes, raters };
});

import { requireAdmin, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { groupShoes, joinCodes } from "@/lib/item-codes";
import { IN_FILTER } from "@/lib/season";

/** Every shoe in the current filter with who rated it what, and how much of it was ordered. */
export const GET = route(async () => {
  await requireAdmin();
  const images = imagesByModel();
  const items = db
    .prepare(
      `SELECT m.id, m.sku, m.name, m.brand, m.category, m.gender, m.active,
              COALESCE(o.cartons, 0) AS ordered
         FROM models m LEFT JOIN (SELECT model_id, SUM(cartons) AS cartons FROM order_items GROUP BY model_id) o ON o.model_id = m.id
        WHERE ${IN_FILTER} ORDER BY m.category, m.sku, m.name`
    )
    .all() as { id: string; sku: string | null; active: number; ordered: number }[];
  const votes = db
    .prepare(`SELECT r.model_id AS modelId, r.user_id AS userId, r.score, r.updated_at AS at
                FROM ratings r JOIN models m ON m.id = r.model_id WHERE ${IN_FILTER}`)
    .all() as { modelId: string; userId: string }[];
  const raters = db
    .prepare(
      `SELECT u.id, u.name, u.is_anonymous AS anonymous FROM users u
        WHERE EXISTS (SELECT 1 FROM ratings r WHERE r.user_id = u.id) ORDER BY u.is_anonymous, u.name`
    )
    .all();
  // Size ranges of one shoe share a line and a vote, unless only one of them is hidden.
  const groups = [1, 0].flatMap((active) => groupShoes(items.filter((i) => i.active === active)));
  const lineOf = new Map(groups.flatMap((g) => g.map((i) => [i.id, g[0].id] as const)));
  const oneVote = new Map(votes.map((v) => [`${lineOf.get(v.modelId)} ${v.userId}`, { ...v, modelId: lineOf.get(v.modelId)! }]));
  return {
    items: groups.map((g) => ({
      ...g[0],
      ids: g.map((i) => i.id),
      sku: joinCodes(g),
      ordered: g.reduce((n, i) => n + i.ordered, 0),
      image: images.get(g[0].id)?.[0] ?? null,
    })),
    votes: [...oneVote.values()],
    raters,
  };
});

import { ApiError, bad, readJson, requireStore, route } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { shoeKey } from "@/lib/item-codes";
import { proposeOrder } from "@/lib/proposal";
import { getSeason, requireOrderingOpen, VISIBLE } from "@/lib/season";
import { orderableItems } from "@/lib/shop";

/** Build the store's draft from the signed-in person's own ratings. */
export const POST = route(async (req: Request) => {
  const { store, user } = await requireStore();
  requireOrderingOpen();
  if (!user) throw bad("כדי להכין טיוטה צריך להיכנס עם השם שדירג");
  const { replace } = await readJson<{ replace?: boolean }>(req);
  const has = (table: string) => !!db.prepare(`SELECT 1 FROM ${table} WHERE store_id = ? LIMIT 1`).get(store.id);
  // A colleague may already be working on this store's order.
  if (!replace && (has("draft_items") || has("store_orders")))
    throw new ApiError(409, "לסניף כבר יש הזמנה או טיוטה", { exists: true });

  const rated = db
    .prepare(`SELECT m.id, m.sku, r.score FROM ratings r JOIN models m ON m.id = r.model_id WHERE r.user_id = ? AND ${VISIBLE}`)
    .all(user.id) as { id: string; sku: string | null; score: number }[];
  if (!rated.length) throw bad("עדיין לא דירגת אף דגם");
  // One rating covers every size range of the shoe, also one that joined the catalog later.
  const byShoe = new Map(rated.map((r) => [shoeKey(r), r.score]));
  const items = orderableItems();
  const scores = new Map(items.flatMap((i) => (byShoe.has(shoeKey(i)) ? [[i.id, byShoe.get(shoeKey(i))!] as const] : [])));
  const proposal = proposeOrder(items, scores, getSeason().rules);
  const offered = new Set(items.map(shoeKey));
  const add = db.prepare(
    `INSERT INTO draft_items (store_id, model_id, cartons, score, suggested, reason) VALUES (?, ?, ?, ?, ?, ?)`
  );
  db.transaction(() => {
    db.prepare(`DELETE FROM draft_items WHERE store_id = ?`).run(store.id);
    for (const [id, s] of proposal) add.run(store.id, id, s.cartons, s.score, s.cartons, s.reason);
  })();
  return { suggested: proposal.size, unavailable: [...byShoe.keys()].filter((k) => !offered.has(k)).length };
});

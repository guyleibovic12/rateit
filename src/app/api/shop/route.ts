import { ApiError, bad, readJson, requireStore, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { getSeason, requireOrderingOpen, VISIBLE } from "@/lib/season";
import { orderableItems, readChoices } from "@/lib/shop";

/** What can be ordered, plus this store's draft, or its sent order when there is no draft. */
export const GET = route(async () => {
  const { store, user } = await requireStore();
  const season = getSeason();
  const order = db.prepare(`SELECT submitted_at AS at FROM store_orders WHERE store_id = ?`).get(store.id) as
    | { at: number }
    | undefined;
  // Once ordering is closed only the sent order counts.
  const draft = season.orderingOpen ? readChoices("draft_items", store.id) : [];
  const images = imagesByModel();
  const mine = user
    ? (db.prepare(`SELECT COUNT(*) AS n FROM ratings r JOIN models m ON m.id = r.model_id WHERE r.user_id = ? AND ${VISIBLE}`).get(user.id) as { n: number }).n
    : 0;
  return {
    season,
    items: orderableItems().map((i) => ({ ...i, images: images.get(i.id) ?? [] })),
    lines: draft.length ? draft : readChoices("order_items", store.id),
    submittedAt: order?.at ?? null,
    hasDraft: draft.length > 0,
    myRatings: mine,
  };
});

/** Keeps only choices for items that can be ordered, and validates the quantities. */
function parseChoices(raw: unknown, items: { id: string }[]) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw bad("הזמנה לא תקינה");
  const choices = new Map<string, number>();
  for (const { id } of items) {
    const q = (raw as Record<string, unknown>)[id];
    if (q === undefined) continue;
    if (typeof q !== "number" || !Number.isInteger(q) || q < 0 || q > 999) throw bad("כמות לא תקינה");
    choices.set(id, q);
  }
  return choices;
}

/** Updates the draft, writing only what changed. What was suggested for each item is carried along. */
function saveDraft(storeId: string, choices: Map<string, number>) {
  const draft = new Map(readChoices("draft_items", storeId).map((c) => [c.id, c]));
  const sent = new Map(readChoices("order_items", storeId).map((c) => [c.id, c]));
  const add = db.prepare(
    `INSERT INTO draft_items (store_id, model_id, cartons, score, suggested, reason) VALUES (?, ?, ?, ?, ?, ?)`
  );
  const change = db.prepare(`UPDATE draft_items SET cartons = ? WHERE store_id = ? AND model_id = ?`);
  const remove = db.prepare(`DELETE FROM draft_items WHERE store_id = ? AND model_id = ?`);
  for (const id of draft.keys()) if (!choices.has(id)) remove.run(storeId, id);
  for (const [id, q] of choices) {
    const now = draft.get(id);
    if (now) {
      if (now.cartons !== q) change.run(q, storeId, id);
      continue;
    }
    const s = sent.get(id);
    add.run(storeId, id, q, s?.score ?? null, s?.suggested ?? null, s?.reason ?? null);
  }
}

/** Autosave of the draft. */
export const PUT = route(async (req: Request) => {
  const { store } = await requireStore();
  requireOrderingOpen();
  const choices = parseChoices((await readJson(req)).choices, orderableItems());
  db.transaction(() => saveDraft(store.id, choices))();
});

/** Send the order, or send it again. Every item needs an explicit decision. */
export const POST = route(async (req: Request) => {
  const { store, user } = await requireStore();
  requireOrderingOpen();
  const items = orderableItems();
  const choices = parseChoices((await readJson(req)).choices, items);
  const missing = items.filter((i) => !choices.has(i.id)).length;
  if (missing) throw new ApiError(409, `נותרו ${missing} דגמים ללא החלטה`, { missing });
  const submittedAt = Date.now();
  const pairs = new Map(items.map((i) => [i.id, i.pairs]));
  const add = db.prepare(
    `INSERT INTO order_items (store_id, model_id, cartons, pairs, score, suggested, reason) VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  db.transaction(() => {
    saveDraft(store.id, choices);
    const lines = readChoices("draft_items", store.id);
    db.prepare(
      `INSERT INTO store_orders (store_id, submitted_at, by_name) VALUES (?, ?, ?)
       ON CONFLICT(store_id) DO UPDATE SET submitted_at = excluded.submitted_at, by_name = excluded.by_name`
    ).run(store.id, submittedAt, user?.name ?? null);
    db.prepare(`DELETE FROM order_items WHERE store_id = ?`).run(store.id);
    for (const l of lines) add.run(store.id, l.id, l.cartons, pairs.get(l.id), l.score, l.suggested, l.reason);
    db.prepare(`DELETE FROM draft_items WHERE store_id = ?`).run(store.id);
  })();
  return { submittedAt };
});

import { ApiError, bad, readJson, requireStore, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { getSeason, ORDERABLE, requireOrderingOpen, VISIBLE } from "@/lib/season";
import { orderableItems, readChoices, type Choice } from "@/lib/shop";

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

type Raw = Record<string, unknown>;
function readRaw(raw: unknown): Raw {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw bad("הזמנה לא תקינה");
  return raw as Raw;
}
function quantity(q: unknown): number {
  if (typeof q !== "number" || !Number.isInteger(q) || q < 0 || q > 999) throw bad("כמות לא תקינה");
  return q;
}

/** Autosave of the draft. Carries only the items that changed. */
export const PUT = route(async (req: Request) => {
  const { store } = await requireStore();
  requireOrderingOpen();
  const raw = readRaw((await readJson(req)).choices);
  const orderable = db.prepare(`SELECT 1 FROM models m WHERE m.id = ? AND ${ORDERABLE}`);
  const changed = Object.keys(raw).filter((id) => orderable.get(id)).map((id) => [id, quantity(raw[id])] as const);
  if (!changed.length) return;
  const save = db.prepare(
    `INSERT INTO draft_items (store_id, model_id, cartons) VALUES (?, ?, ?)
     ON CONFLICT(store_id, model_id) DO UPDATE SET cartons = excluded.cartons`
  );
  db.transaction(() => {
    // Changing an order that was sent starts from what was sent.
    if (!db.prepare(`SELECT 1 FROM draft_items WHERE store_id = ? LIMIT 1`).get(store.id))
      db.prepare(
        `INSERT INTO draft_items (store_id, model_id, cartons, score, suggested, reason)
         SELECT store_id, model_id, cartons, score, suggested, reason FROM order_items WHERE store_id = ?`
      ).run(store.id);
    for (const [id, q] of changed) save.run(store.id, id, q);
  })();
});

/** Send the order, or send it again. Every item needs an explicit decision. */
export const POST = route(async (req: Request) => {
  const { store, user } = await requireStore();
  requireOrderingOpen();
  const raw = readRaw((await readJson(req)).choices);
  const items = orderableItems();
  const missing = items.filter((i) => raw[i.id] === undefined).length;
  const chosen = items.filter((i) => raw[i.id] !== undefined).map((i) => ({ ...i, cartons: quantity(raw[i.id]) }));
  if (missing) throw new ApiError(409, `נותרו ${missing} דגמים ללא החלטה`, { missing });
  const submittedAt = Date.now();
  const draft = new Map(readChoices("draft_items", store.id).map((c) => [c.id, c]));
  const sent = new Map(
    (db.prepare(`SELECT model_id AS id, cartons, pairs, score, suggested, reason FROM order_items WHERE store_id = ?`).all(store.id) as (Choice & { pairs: number })[])
      .map((c) => [c.id, c])
  );
  const put = db.prepare(
    `INSERT INTO order_items (store_id, model_id, cartons, pairs, score, suggested, reason) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(store_id, model_id) DO UPDATE SET cartons = excluded.cartons, pairs = excluded.pairs,
       score = excluded.score, suggested = excluded.suggested, reason = excluded.reason`
  );
  const remove = db.prepare(`DELETE FROM order_items WHERE store_id = ? AND model_id = ?`);
  db.transaction(() => {
    db.prepare(
      `INSERT INTO store_orders (store_id, submitted_at, by_name) VALUES (?, ?, ?)
       ON CONFLICT(store_id) DO UPDATE SET submitted_at = excluded.submitted_at, by_name = excluded.by_name`
    ).run(store.id, submittedAt, user?.name ?? null);
    // Only what is different from the order already sent is written.
    for (const { id, cartons, pairs } of chosen) {
      const was = sent.get(id);
      sent.delete(id);
      const from = draft.get(id) ?? was;
      const line = [cartons, pairs, from?.score ?? null, from?.suggested ?? null, from?.reason ?? null];
      const before = was && [was.cartons, was.pairs, was.score, was.suggested, was.reason];
      if (!before || line.some((v, i) => v !== before[i])) put.run(store.id, id, ...line);
    }
    for (const id of sent.keys()) remove.run(store.id, id);
    db.prepare(`DELETE FROM draft_items WHERE store_id = ?`).run(store.id);
  })();
  return { submittedAt };
});

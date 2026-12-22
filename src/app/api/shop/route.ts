import { ApiError, bad, readJson, requireStore, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { getSeason, ORDERABLE, requireOrderingOpen } from "@/lib/season";

const orderable = () =>
  db
    .prepare(
      `SELECT m.id, m.sku, m.name, m.brand, m.category, m.gender, m.sizes, m.notes, m.pairs,
              m.decision_level AS level, m.rec_cartons AS recommended
         FROM models m WHERE ${ORDERABLE} ORDER BY m.category, m.gender, m.sku`
    )
    .all() as { id: string; pairs: number }[];

/** The approved collection plus this store's draft, or its submitted order when there is no draft. */
export const GET = route(async () => {
  const store = await requireStore();
  const season = getSeason();
  const order = db.prepare(`SELECT submitted_at AS t FROM store_orders WHERE store_id = ?`).get(store.id) as
    | { t: number }
    | undefined;
  // Before the window opens the collection is still being decided, so nothing is shown.
  if (season.stage === "rating" || season.stage === "decision")
    return { season, items: [], choices: {}, submittedAt: order?.t ?? null, hasDraft: false };

  const read = (table: "draft_items" | "order_items") =>
    db.prepare(`SELECT model_id AS id, cartons FROM ${table} WHERE store_id = ?`).all(store.id) as {
      id: string;
      cartons: number;
    }[];
  // Once the window is closed only the submitted order counts.
  const draft = season.orderingOpen ? read("draft_items") : [];
  const images = imagesByModel();
  return {
    season,
    items: orderable().map((i) => ({ ...i, images: images.get(i.id) ?? [] })),
    choices: Object.fromEntries((draft.length ? draft : read("order_items")).map((r) => [r.id, r.cartons])),
    submittedAt: order?.t ?? null,
    hasDraft: draft.length > 0,
  };
});

/** Keeps only choices for items that can be ordered, and validates the quantities. */
function readChoices(raw: unknown, items: { id: string }[]) {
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

/** Autosave of the draft. */
export const PUT = route(async (req: Request) => {
  const store = await requireStore();
  requireOrderingOpen();
  const choices = readChoices((await readJson(req)).choices, orderable());
  const add = db.prepare(`INSERT INTO draft_items (store_id, model_id, cartons) VALUES (?, ?, ?)`);
  db.transaction(() => {
    db.prepare(`DELETE FROM draft_items WHERE store_id = ?`).run(store.id);
    for (const [id, q] of choices) add.run(store.id, id, q);
  })();
});

/** Submit, or resubmit, the order. Every approved item needs an explicit decision. */
export const POST = route(async (req: Request) => {
  const store = await requireStore();
  requireOrderingOpen();
  const items = orderable();
  const choices = readChoices((await readJson(req)).choices, items);
  const missing = items.filter((i) => !choices.has(i.id)).length;
  if (missing) throw new ApiError(409, `נותרו ${missing} דגמים ללא החלטה`, { missing });
  const submittedAt = Date.now();
  const add = db.prepare(`INSERT INTO order_items (store_id, model_id, cartons, pairs) VALUES (?, ?, ?, ?)`);
  db.transaction(() => {
    db.prepare(
      `INSERT INTO store_orders (store_id, submitted_at) VALUES (?, ?)
       ON CONFLICT(store_id) DO UPDATE SET submitted_at = excluded.submitted_at`
    ).run(store.id, submittedAt);
    db.prepare(`DELETE FROM order_items WHERE store_id = ?`).run(store.id);
    for (const i of items) add.run(store.id, i.id, choices.get(i.id)!, i.pairs);
    db.prepare(`DELETE FROM draft_items WHERE store_id = ?`).run(store.id);
  })();
  return { submittedAt };
});

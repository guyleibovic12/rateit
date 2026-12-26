import { randomUUID } from "node:crypto";
import { db } from "./db";
import { modelColorKey, photoCodeCandidates } from "./item-codes";
import type { Model } from "./types";

// ── item import ──

export interface ItemInput {
  code: string | null;
  name: string | null;
  brand: string | null;
  category: string | null;
  gender: string | null;
  sizes: string | null;
  notes: string | null;
  series: string | null;
  param22: string | null;
  pairs: number | null;
  skus: string[];
}

const FIELDS = ["brand", "category", "gender", "sizes", "notes", "series", "param22", "pairs"] as const;

/**
 * Add new items and update existing ones. An empty cell never erases a stored
 * value, and ratings and decisions are never touched.
 */
export function importItems(items: ItemInput[]) {
  const byCode = db.prepare(`SELECT id FROM models WHERE sku = ? AND sku != ''`);
  const byName = db.prepare(`SELECT id FROM models WHERE name = ? AND (sku IS NULL OR sku = '')`);
  const update = db.prepare(
    `UPDATE models SET name = COALESCE(?, name), skus = COALESCE(?, skus),
       ${FIELDS.map((f) => `${f} = COALESCE(?, ${f})`).join(", ")} WHERE id = ?`
  );
  const insert = db.prepare(
    `INSERT INTO models (id, sku, name, skus, ${FIELDS.join(", ")})
     VALUES (?, ?, ?, ?, ${FIELDS.map(() => "?").join(", ")})`
  );
  let created = 0;
  let updated = 0;
  db.transaction(() => {
    for (const it of items) {
      const row = (it.code ? byCode.get(it.code) : byName.get(it.name)) as { id: string } | undefined;
      const values = FIELDS.map((f) => it[f] || null);
      const skus = it.skus.length ? JSON.stringify(it.skus) : null;
      if (row) {
        update.run(it.name, skus, ...values, row.id);
        updated++;
      } else {
        insert.run(randomUUID(), it.code, it.name || it.code, skus, ...values);
        created++;
      }
    }
  })();
  const linked = linkUnassignedPhotos();
  return { created, updated, linked };
}

// ── photo matching ──

type Ref = Pick<Model, "id" | "sku" | "name">;

const loose = (s: string) => s.trim().toLowerCase().replace(/[\s_\-–—]+/g, " ");
/** `needle` appears in `hay` as whole words, so "123" never matches "1234". */
const containsWords = (hay: string, needle: string) => ` ${hay} `.includes(` ${needle} `);

/**
 * Finds the model a photo belongs to from its file name. In order: the exact
 * code, the same model-color written differently (dash, B/S marker), the same
 * name, and finally a name with extras such as "123456-001_2".
 */
export function buildPhotoMatcher(models: Ref[]) {
  const exact = new Map<string, string>();
  const byKey = new Map<string, string>();
  const names = new Map<string, string>();
  const partial: { text: string; id: string }[] = [];
  for (const m of models) {
    if (m.sku) {
      for (const c of photoCodeCandidates(m.sku)) if (!exact.has(c)) exact.set(c, m.id);
      const key = modelColorKey(m.sku);
      if (!byKey.has(key)) byKey.set(key, m.id);
      partial.push({ text: loose(m.sku), id: m.id });
    }
    const n = loose(m.name);
    if (!names.has(n)) names.set(n, m.id);
    if (n.length >= 4) partial.push({ text: n, id: m.id });
  }
  partial.sort((a, b) => b.text.length - a.text.length);

  return (fileName: string): string | null => {
    const base = fileName.replace(/\\/g, "/").split("/").pop()!.replace(/\.[^.]+$/, "").trim();
    // "code_2" / "code (2)": an additional photo of the same item
    const root = base.replace(/(?:[_\s]+\d{1,2}|\s*\(\d{1,2}\))$/, "");
    for (const c of [base, root]) {
      const hit = exact.get(c) ?? byKey.get(modelColorKey(c)) ?? names.get(loose(c));
      if (hit) return hit;
    }
    const text = loose(base);
    return partial.find((p) => p.text && containsWords(text, p.text))?.id ?? null;
  };
}

export const allModelRefs = () => db.prepare(`SELECT id, sku, name FROM models`).all() as Ref[];

/** Photos uploaded before their item existed get linked once the item arrives. */
export function linkUnassignedPhotos(): number {
  const photos = db
    .prepare(`SELECT id, original_name FROM images WHERE model_id IS NULL AND original_name IS NOT NULL`)
    .all() as { id: string; original_name: string }[];
  if (!photos.length) return 0;
  const match = buildPhotoMatcher(allModelRefs());
  const set = db.prepare(`UPDATE images SET model_id = ? WHERE id = ?`);
  let n = 0;
  for (const p of photos) {
    const id = match(p.original_name);
    if (id) {
      set.run(id, p.id);
      n++;
    }
  }
  return n;
}

/**
 * File names per model, in display order. 272338B35 and 272338S35 are the same
 * shoe in a photo, so a model without photos shows those of its twin.
 */
export function imagesByModel(): Map<string, string[]> {
  const rows = db
    .prepare(
      `SELECT model_id, filename FROM images WHERE model_id IS NOT NULL ORDER BY sort_order, original_name`
    )
    .all() as { model_id: string; filename: string }[];
  const map = new Map<string, string[]>();
  for (const r of rows) {
    const list = map.get(r.model_id);
    if (list) list.push(r.filename);
    else map.set(r.model_id, [r.filename]);
  }
  const models = allModelRefs().filter((m) => m.sku);
  const byKey = new Map<string, string[]>();
  for (const m of models) {
    const own = map.get(m.id);
    if (own && !byKey.has(modelColorKey(m.sku))) byKey.set(modelColorKey(m.sku), own);
  }
  for (const m of models) {
    const shared = byKey.get(modelColorKey(m.sku));
    if (shared && !map.has(m.id)) map.set(m.id, shared);
  }
  return map;
}

/** Before a model is deleted: hand its photos to a twin that shows them too. */
export function handOverPhotos(id: string) {
  const all = allModelRefs();
  const me = all.find((m) => m.id === id);
  if (!me?.sku) return;
  const twin = all.find((m) => m.id !== id && m.sku && modelColorKey(m.sku) === modelColorKey(me.sku));
  if (twin) db.prepare(`UPDATE images SET model_id = ? WHERE model_id = ?`).run(twin.id, id);
}

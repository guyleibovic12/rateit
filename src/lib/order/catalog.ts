import { randomUUID } from "node:crypto";
import path from "node:path";
import { db as sqlite } from "@/lib/db";
import {
  isCentralCode,
  isParentSku,
  modelColorKey,
  photoCodeCandidates,
} from "./item-codes";
import { removePhoto } from "./storage";

// The ordering catalog is the rating catalog: a row in `models` with
// `pairs` set is orderable. `sku` is the model-color code (e.g. 123456-001).
// Photos are `images` rows; a photo whose code matches a model is linked to it
// so raters and franchises see the same picture.

export interface CatalogItem {
  code: string;
  model: string;
  description: string;
  family: string;
  gender: string;
  sizes: string;
  pairs: number;
  series: string;
  skus: string[];
  photo: string | null;
}

interface PhotoIndex {
  exact: Map<string, string>;
  matched: Map<string, string>;
  linked: Map<string, string>;
}

export const imageCodeOf = (name: string) =>
  path.basename(name.replace(/\\/g, "/")).replace(/\.[^.]+$/, "").trim();

export function photoIndex(): PhotoIndex {
  const rows = sqlite
    .prepare(
      `SELECT i.code, i.filename, m.sku
         FROM images i LEFT JOIN models m ON m.id = i.model_id
        ORDER BY i.sort_order ASC`
    )
    .all() as { code: string | null; filename: string; sku: string | null }[];

  const exact = new Map<string, string>();
  const matched = new Map<string, string>();
  const linked = new Map<string, string>();
  for (const r of rows) {
    if (r.code) {
      if (!exact.has(r.code)) exact.set(r.code, r.filename);
      const key = modelColorKey(r.code);
      if (!matched.has(key)) matched.set(key, r.filename);
    }
    if (r.sku && !linked.has(r.sku)) linked.set(r.sku, r.filename);
  }
  return { exact, matched, linked };
}

/** Same precedence as the papaya catalog: exact code, then model-color key, then a linked image. */
export function photoFilenameFor(code: string, index: PhotoIndex): string | null {
  const candidates = photoCodeCandidates(code);
  for (const c of candidates) {
    const f = index.exact.get(c);
    if (f) return f;
  }
  return (
    index.matched.get(modelColorKey(code)) ??
    candidates.map((c) => index.linked.get(c)).find(Boolean) ??
    null
  );
}

export function catalogItems(): CatalogItem[] {
  const index = photoIndex();
  const rows = sqlite
    .prepare(
      `SELECT sku AS code, name AS model, COALESCE(description, '') AS description,
              COALESCE(family, '') AS family, COALESCE(gender, '') AS gender,
              COALESCE(sizes, '') AS sizes, pairs, COALESCE(series, '') AS series,
              COALESCE(skus, '[]') AS skus
         FROM models
        WHERE active = 1 AND pairs IS NOT NULL AND sku IS NOT NULL AND sku != ''
        ORDER BY family, gender, sku`
    )
    .all() as (Omit<CatalogItem, "skus" | "photo"> & { skus: string })[];

  return rows
    .filter((p) => !isCentralCode(p.code))
    .map((p) => ({
      ...p,
      gender: p.gender || "לא צוין",
      skus: (JSON.parse(p.skus) as string[]).filter((s) => !isParentSku(s, p.code)),
      photo: photoFilenameFor(p.code, index)
        ? "/api/order/image?code=" + encodeURIComponent(p.code)
        : null,
    }));
}

/** Rating count and average per catalog code, shown next to each franchise order line. */
export function ratingStatsBySku(): Map<string, { count: number; avg: number | null }> {
  const rows = sqlite
    .prepare(
      `SELECT m.sku AS sku, COUNT(r.id) AS count, AVG(r.score) AS avg
         FROM ratings r JOIN models m ON m.id = r.model_id
        WHERE m.sku IS NOT NULL AND m.sku != ''
        GROUP BY m.sku`
    )
    .all() as { sku: string; count: number; avg: number | null }[];
  return new Map(
    rows.map((r) => [
      r.sku,
      { count: r.count, avg: r.avg == null ? null : Math.round(r.avg * 100) / 100 },
    ])
  );
}

type ModelRef = { id: string; sku: string };

function modelForPhoto(code: string, models: ModelRef[]): string | null {
  return (
    models.find((m) => m.sku === code || photoCodeCandidates(m.sku).includes(code))?.id ??
    null
  );
}

function allModelRefs(): ModelRef[] {
  return sqlite
    .prepare(`SELECT id, sku FROM models WHERE sku IS NOT NULL AND sku != ''`)
    .all() as ModelRef[];
}

/** Link photos uploaded before their model existed. Run after a catalog import. */
export function linkPhotosToModels() {
  const orphans = sqlite
    .prepare(`SELECT id, code FROM images WHERE code IS NOT NULL AND model_id IS NULL`)
    .all() as { id: string; code: string }[];
  if (!orphans.length) return;
  const models = allModelRefs();
  const update = sqlite.prepare(`UPDATE images SET model_id = ? WHERE id = ?`);
  for (const o of orphans) {
    const modelId = modelForPhoto(o.code, models);
    if (modelId) update.run(modelId, o.id);
  }
}

/** Store a photo's metadata under its code, replacing any earlier file for that code. */
export async function registerPhoto(name: string, filename: string): Promise<string> {
  const code = imageCodeOf(name);
  if (!code || code.length > 200) throw new Error("שם תמונה שגוי");

  const old = sqlite
    .prepare(`SELECT id, filename FROM images WHERE code = ?`)
    .get(code) as { id: string; filename: string } | undefined;
  const modelId = modelForPhoto(code, allModelRefs());

  if (old) {
    sqlite
      .prepare(
        `UPDATE images SET filename = ?, original_name = ?, updated = ?, model_id = COALESCE(?, model_id) WHERE id = ?`
      )
      .run(filename, name, Date.now(), modelId, old.id);
    if (old.filename !== filename) await removePhoto(old.filename);
  } else {
    sqlite
      .prepare(
        `INSERT INTO images (id, model_id, original_name, filename, sort_order, code, updated) VALUES (?, ?, ?, ?, 0, ?, ?)`
      )
      .run(randomUUID(), modelId, name, filename, code, Date.now());
  }
  return code;
}

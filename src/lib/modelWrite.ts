import { randomUUID } from "node:crypto";
import { bad } from "./api-utils";
import { linkUnassignedPhotos } from "./catalog";
import { db } from "./db";

const TEXT = ["sku", "name", "brand", "category", "gender", "sizes", "notes", "param22"] as const;

/** Validated column values for whichever fields the request carries. */
function readFields(body: Record<string, unknown>): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const f of TEXT) if (body[f] !== undefined) out[f] = String(body[f] ?? "").trim() || null;
  if ("name" in out && !out.name) throw bad("שם דגם הוא שדה חובה");
  if (body.pairs !== undefined) {
    const n = body.pairs === null || body.pairs === "" ? null : Number(body.pairs);
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 10000)) throw bad("זוגות בקרטון: מספר שלם בין 1 ל-10,000");
    out.pairs = n;
  }
  if (body.active !== undefined) out.active = body.active ? 1 : 0;
  return out;
}

function checkSku(sku: unknown, exceptId: string) {
  if (sku && db.prepare(`SELECT 1 FROM models WHERE sku = ? AND sku != '' AND id != ?`).get(sku, exceptId))
    throw bad(`קוד ${sku} כבר קיים בקטלוג`);
}

export function createModel(body: Record<string, unknown>): string {
  const id = randomUUID();
  const f = readFields(body);
  checkSku(f.sku, id);
  const cols = Object.keys(f);
  db.prepare(
    `INSERT INTO models (id, ${cols.join(", ")}) VALUES (?, ${cols.map(() => "?").join(", ")})`
  ).run(id, ...Object.values(f));
  linkUnassignedPhotos();
  return id;
}

export function updateModel(id: string, body: Record<string, unknown>) {
  const f = readFields(body);
  checkSku(f.sku, id);
  const cols = Object.keys(f);
  if (!cols.length) return;
  const r = db
    .prepare(`UPDATE models SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`)
    .run(...Object.values(f), id);
  if (!r.changes) throw bad("הדגם לא נמצא");
  if (f.sku || f.name) linkUnassignedPhotos();
}

export function setPairs(ids: string[], value: unknown) {
  const { pairs } = readFields({ pairs: value ?? null });
  if (pairs === null) throw bad("זוגות בקרטון: מספר שלם בין 1 ל-10,000");
  const set = db.prepare(`UPDATE models SET pairs = ? WHERE id = ?`);
  db.transaction(() => ids.forEach((id) => set.run(pairs, id)))();
}

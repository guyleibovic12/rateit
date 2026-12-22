import { db } from "./db";
import { ORDERABLE } from "./season";
import type { Level } from "./levels";

export interface OrderableItem {
  id: string;
  sku: string | null;
  name: string;
  brand: string | null;
  category: string | null;
  gender: string | null;
  sizes: string | null;
  notes: string | null;
  pairs: number;
}
export const orderableItems = () =>
  db
    .prepare(
      `SELECT m.id, m.sku, m.name, m.brand, m.category, m.gender, m.sizes, m.notes, m.pairs
         FROM models m WHERE ${ORDERABLE} ORDER BY m.category, m.gender, m.sku`
    )
    .all() as OrderableItem[];

export interface Choice {
  id: string;
  cartons: number;
  score: Level | null;
  suggested: number | null;
  reason: string | null;
}
export const readChoices = (table: "draft_items" | "order_items", storeId: string) =>
  db.prepare(`SELECT model_id AS id, cartons, score, suggested, reason FROM ${table} WHERE store_id = ?`).all(storeId) as Choice[];

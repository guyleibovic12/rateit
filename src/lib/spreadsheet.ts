// Reading and writing spreadsheets in the browser. The xlsx library is loaded on first use.
import Papa from "papaparse";
import { isCentralMarker, isParentSku } from "./item-codes";

/** First sheet as rows of trimmed text. */
export async function readSheet(file: File): Promise<string[][]> {
  let rows: unknown[][];
  if (/\.(csv|tsv|txt)$/i.test(file.name)) {
    const bytes = await file.arrayBuffer();
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1255").decode(bytes); // Hebrew CSV saved by Excel
    }
    rows = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: true }).data;
  } else if (/\.xlsx?$/i.test(file.name)) {
    const XLSX = await import("xlsx");
    const book = XLSX.read(await file.arrayBuffer());
    rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[book.SheetNames[0]], {
      header: 1,
      raw: false,
      defval: "",
    });
  } else {
    throw new Error("יש לבחור קובץ Excel או CSV");
  }
  return rows.map((r) => Array.from(r, (c) => String(c ?? "").trim())).filter((r) => r.some(Boolean));
}

export type Cell = string | number;
export async function downloadSheets(name: string, sheets: { name: string; rows: Cell[][] }[]) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  book.Workbook = { Views: [{ RTL: true }] };
  for (const s of sheets) {
    const sheet = XLSX.utils.aoa_to_sheet(s.rows);
    sheet["!cols"] = (s.rows[0] ?? []).map((_, i) => ({
      wch: Math.min(40, 3 + Math.max(...s.rows.map((r) => String(r[i] ?? "").length))),
    }));
    XLSX.utils.book_append_sheet(book, sheet, s.name);
  }
  XLSX.writeFile(book, `${name.replace(/[\\/:*?"<>|]/g, "-")}.xlsx`, { compression: true });
}

/**
 * An order as a file to load into Priority: the item code exactly as it came from
 * the item card, and the quantity in pairs, which is the unit Priority counts in.
 * Nothing that was not ordered, and no totals, because every row is loaded.
 */
export function priorityRows(lines: { store: string; sku: string; cartons: number; pairs: number }[], manyStores: boolean): Cell[][] {
  const rows = lines
    .filter((l) => l.sku && l.cartons > 0)
    .map((l) => [...(manyStores ? [l.store] : []), l.sku, l.cartons * l.pairs]);
  return [[...(manyStores ? ["סניף"] : []), 'מק"ט', "כמות"], ...rows];
}

// ── catalog import ──

export interface ImportItem {
  code: string;
  name: string;
  brand: string;
  category: string;
  gender: string;
  sizes: string;
  notes: string;
  series: string;
  param22: string;
  pairs: number | null;
  skus: string[];
}

/**
 * One importer for both kinds of file. A Priority item card has a row per size
 * plus a model-color column that rows are grouped by. A plain list has one row
 * per model, whose SKU is its code.
 */
export const FIELDS = [
  { id: "code", label: "דגם-צבע", names: ["דגם-צבע", "דגם צבע", "modelcolor"] },
  { id: "sku", label: 'מק"ט', names: ['מק"ט', "מקט", "sku", "מספר פריט", "קוד", "code"] },
  { id: "center", label: "פריט מרכז (V / כן)", names: ["פריט מרכז", "פריט מרכזי", "central item", "is parent", "is master"] },
  { id: "name", label: "שם / תיאור הפריט", names: ["שם דגם", "שם", "name", "תיאור הפריט", "תאור הפריט", "דגם", "model", "תיאור", "תאור", "description"] },
  { id: "brand", label: "מותג", names: ["מותג", "brand", "חברה"] },
  { id: "category", label: "משפחה", names: ["משפחה של הפריט", "משפחה", "משפחת פריט", "family", "קטגוריה", "category", "סוג"] },
  { id: "gender", label: "מין", names: ["מין", "מגדר", "gender", "מין הפריט"] },
  { id: "sizes", label: "טווח מידות", names: ["טווח מידות לפריט", "טווח מידות", "מידות", "sizes"] },
  { id: "series", label: "סדרת רשת / זוגות בקרטון", names: ["זוגות בקרטון", "כמות בקרטון", "סדרת רשת", "סדרה", "pairs", "carton"] },
  { id: "param22", label: "פרמטר 22 (קהל)", names: ["תיאור פרמטר 22", "תאור פרמטר 22", "שם פרמטר 22", "ערך פרמטר 22", "פרמטר 22", "פרמטר מספר 22", "parameter 22", "param 22"] },
  { id: "notes", label: "הערות", names: ["הערות", "notes", "תיאור", "תאור", "description"] },
] as const;
export type FieldId = (typeof FIELDS)[number]["id"];
export type Mapping = Record<FieldId, number>;

const norm = (s: string) => s.toLowerCase().replace(/[\s\-–—_/"'״׳]/g, "");

export function guessMapping(headers: string[]): Mapping {
  const used = new Set<number>();
  const keys = headers.map(norm);
  const hasCode = keys.some((k) => FIELDS[0].names.some((n) => norm(n) === k));
  const out = {} as Mapping;
  for (const f of FIELDS) {
    out[f.id] = -1;
    for (const n of f.names) {
      // In an item card "דגם" is the bare model number, not a name.
      if (hasCode && f.id === "name" && (n === "דגם" || n === "model")) continue;
      const i = keys.findIndex((k, idx) => k === norm(n) && !used.has(idx));
      if (i >= 0) {
        out[f.id] = i;
        used.add(i);
        break;
      }
    }
  }
  return out;
}

/** A bare number, or a number with a unit. "10-20" is ambiguous, so it is left for a person. */
function pairsFrom(series: string): number | null {
  const n = Number(/^(\d+)\s*(?:זוגות?|יחידות?|יח['׳]?)?$/.exec(series)?.[1] ?? 0);
  return n >= 1 && n <= 10000 ? n : null;
}

export function itemsFrom(rows: string[][], map: Mapping): { items: ImportItem[]; warnings: string[] } {
  const grouped = map.code >= 0;
  const items = new Map<string, ImportItem>();
  const conflicts = new Set<string>();
  const mixed = new Set<string>(); // sizes that disagree on parameter 22
  let parents = 0;
  let skipped = 0;

  for (const row of rows) {
    const get = (id: FieldId) => (map[id] >= 0 ? (row[map[id]] ?? "") : "");
    const sku = get("sku");
    const code = grouped ? get("code") : sku;
    const name = get("name");
    if (grouped && (isCentralMarker(get("center")) || isParentSku(sku, code))) {
      parents++;
      continue;
    }
    const isTotal = /^(סה.?כ|סך הכל|total)$/i.test(code || name);
    const incomplete = grouped
      ? !code || (map.sku >= 0 && !sku) || (map.category >= 0 && !get("category"))
      : !code && !name;
    if (isTotal || incomplete) {
      skipped++;
      continue;
    }

    const item: ImportItem = {
      code,
      name: name || code,
      brand: get("brand"),
      category: get("category"),
      gender: get("gender"),
      sizes: get("sizes"),
      notes: get("notes"),
      series: get("series"),
      param22: get("param22"),
      pairs: pairsFrom(get("series")),
      skus: grouped && sku ? [sku] : [],
    };
    const key = code || `name:${name}`;
    const seen = items.get(key);
    if (!seen) {
      items.set(key, item);
      continue;
    }
    if (item.skus[0] && !seen.skus.includes(item.skus[0])) seen.skus.push(item.skus[0]);
    if (seen.name === seen.code) seen.name = item.name;
    if (!seen.param22) seen.param22 = item.param22;
    else if (item.param22 && item.param22 !== seen.param22) mixed.add(key);
    if (seen.pairs !== item.pairs || seen.category !== item.category || seen.gender !== item.gender) {
      conflicts.add(key);
    }
  }
  for (const key of conflicts) items.get(key)!.pairs = null;

  const warnings: string[] = [];
  if (parents) warnings.push(`שורות של פריטי מרכז שדולגו: ${parents}`);
  if (skipped) warnings.push(`שורות חסרות או שורות סיכום שדולגו: ${skipped}`);
  if (mixed.size) warnings.push(`פרמטר 22 שונה בין המידות, נלקח הערך הראשון: ${[...mixed].slice(0, 5).join(", ")}${mixed.size > 5 ? ` ועוד ${mixed.size - 5}` : ""}`);
  if (conflicts.size) {
    warnings.push(`נתונים לא אחידים בין המידות, יש לקבוע זוגות בקרטון: ${[...conflicts].slice(0, 5).join(", ")}${conflicts.size > 5 ? ` ועוד ${conflicts.size - 5}` : ""}`);
  }
  return { items: [...items.values()], warnings };
}

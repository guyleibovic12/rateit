import { parseJsonResponse } from "./fetchJson";

export interface ImportResult {
  created: number;
  updated: number;
  total: number;
}

type Row = Record<string, unknown>;

const CHUNK = 100;

const COLUMNS = {
  sku: ["sku", "מקט", "קוד", "code"],
  name: ["name", "שם", "דגם", "model", "שם דגם"],
  brand: ["brand", "מותג", "חברה"],
  category: ["category", "קטגוריה", "סוג"],
  notes: ["notes", "הערות", "תיאור", "description"],
};

// Drops quote marks so that מק"ט, מק״ט and מקט are the same column
function normalizeKey(key: string): string {
  return key.replace(/["'״׳]/g, "").trim().toLowerCase();
}

function pick(row: Row, keys: string[]): string {
  for (const [k, v] of Object.entries(row)) {
    if (keys.includes(normalizeKey(k)) && v !== undefined && v !== null) return String(v).trim();
  }
  return "";
}

async function readRows(file: File): Promise<Row[]> {
  if (file.name.toLowerCase().endsWith(".csv")) {
    const { default: Papa } = await import("papaparse");
    return Papa.parse<Row>(await file.text(), { header: true, skipEmptyLines: true }).data;
  }
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer());
  return XLSX.utils.sheet_to_json<Row>(workbook.Sheets[workbook.SheetNames[0]], { defval: "" });
}

export async function importModels(file: File): Promise<ImportResult> {
  const rows = (await readRows(file))
    .map((row) => ({
      sku: pick(row, COLUMNS.sku),
      name: pick(row, COLUMNS.name),
      brand: pick(row, COLUMNS.brand),
      category: pick(row, COLUMNS.category),
      notes: pick(row, COLUMNS.notes),
    }))
    .filter((r) => r.name);

  const result: ImportResult = { created: 0, updated: 0, total: 0 };
  for (let i = 0; i < rows.length; i += CHUNK) {
    const res = await fetch("/api/models/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows: rows.slice(i, i + CHUNK) }),
    });
    const { ok, data } = await parseJsonResponse<ImportResult>(res);
    if (!ok) throw new Error((data as { error?: string }).error || "שגיאה בייבוא");
    const d = data as ImportResult;
    result.created += d.created;
    result.updated += d.updated;
    result.total += d.total;
  }
  return result;
}

import { ApiError } from "./api-utils";
import { db } from "./db";
import { DEFAULT_RULES } from "./proposal";
import type { Season } from "./types";

const FILTER = `(SELECT json_extract(value, '$') FROM settings WHERE key = 'param22')`;
/** SQL condition: the model passes the manager's parameter 22 filter, if one is set. */
export const IN_FILTER = `(${FILTER} IS NULL OR m.param22 IS ${FILTER})`;
/** SQL condition for a model that people see and rate. */
export const VISIBLE = `m.active = 1 AND ${IN_FILTER}`;
/** SQL condition for a model that can be ordered. */
export const ORDERABLE = `${VISIBLE} AND m.pairs > 0`;

const todayInIsrael = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());

export function getSeason(): Season {
  const rows = db.prepare(`SELECT key, value FROM settings`).all() as { key: string; value: string }[];
  const s = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)]));
  const open: boolean = s.open ?? s.stage !== "closed";
  const deadline: string | null = s.deadline ?? null;
  return {
    name: s.name ?? "העונה הבאה",
    open,
    deadline,
    param22: s.param22 ?? null,
    rules: { ...DEFAULT_RULES, ...s.rules },
    orderingOpen: open && (!deadline || todayInIsrael() <= deadline),
  };
}

export function saveSeason(patch: Partial<Pick<Season, "name" | "open" | "deadline" | "rules" | "param22">>) {
  const put = db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  );
  db.transaction(() => {
    for (const [k, v] of Object.entries(patch)) if (v !== undefined) put.run(k, JSON.stringify(v));
  })();
}

export function requireRatingOpen() {
  if (!getSeason().open) throw new ApiError(409, "הדירוג סגור כרגע");
}
export function requireOrderingOpen() {
  if (!getSeason().orderingOpen) throw new ApiError(409, "ההזמנות סגורות כרגע");
}

import { ApiError } from "./api-utils";
import { db } from "./db";
import { DEFAULT_RULES } from "./proposal";
import type { Season } from "./types";

/** SQL condition for a model that can be ordered. */
export const ORDERABLE = `m.active = 1 AND m.pairs > 0`;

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
    rules: { ...DEFAULT_RULES, ...s.rules },
    orderingOpen: open && (!deadline || todayInIsrael() <= deadline),
  };
}

export function saveSeason(patch: Partial<Pick<Season, "name" | "open" | "deadline" | "rules">>) {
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

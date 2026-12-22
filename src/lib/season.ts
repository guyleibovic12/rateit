import { ApiError } from "./api-utils";
import { db } from "./db";
import { DEFAULT_CARTONS } from "./levels";
import type { Season, Stage } from "./types";

export const STAGES: Stage[] = ["rating", "decision", "ordering", "closed"];

/** SQL condition for a model that franchise stores can see and order. */
export const ORDERABLE = `m.active = 1 AND m.decision_level >= 2 AND m.pairs > 0`;

const todayInIsrael = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());

export function getSeason(): Season {
  const rows = db.prepare(`SELECT key, value FROM settings`).all() as { key: string; value: string }[];
  const s = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)]));
  const stage: Stage = s.stage ?? "rating";
  const deadline: string | null = s.deadline ?? null;
  return {
    name: s.name ?? "העונה הבאה",
    stage,
    deadline,
    cartons: { ...DEFAULT_CARTONS, ...s.cartons },
    ratingOpen: stage === "rating",
    orderingOpen: stage === "ordering" && (!deadline || todayInIsrael() <= deadline),
  };
}

export function saveSeason(patch: Partial<Pick<Season, "name" | "stage" | "deadline" | "cartons">>) {
  const put = db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  );
  db.transaction(() => {
    for (const [k, v] of Object.entries(patch)) if (v !== undefined) put.run(k, JSON.stringify(v));
  })();
}

export function requireRatingOpen() {
  if (!getSeason().ratingOpen) throw new ApiError(409, "שלב הדירוג נסגר");
}
export function requireOrderingOpen() {
  if (!getSeason().orderingOpen) throw new ApiError(409, "ההזמנות סגורות כרגע");
}

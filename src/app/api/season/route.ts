import { bad, readJson, requireAdmin, route } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { getSeason, ORDERABLE, saveSeason, STAGES } from "@/lib/season";
import type { CartonsByLevel } from "@/lib/levels";
import type { Season, Stage } from "@/lib/types";

export const PATCH = route(async (req: Request) => {
  await requireAdmin();
  const b = await readJson<Partial<Season>>(req);
  const patch: Parameters<typeof saveSeason>[0] = {};

  if (b.name !== undefined) {
    patch.name = String(b.name).trim().slice(0, 60);
    if (!patch.name) throw bad("יש להזין שם לעונה");
  }
  if (b.deadline !== undefined) {
    if (b.deadline !== null && !/^\d{4}-\d{2}-\d{2}$/.test(b.deadline)) throw bad("תאריך לא תקין");
    patch.deadline = b.deadline;
  }
  if (b.cartons !== undefined) {
    const c = b.cartons as CartonsByLevel;
    if (![c[2], c[3], c[4]].every((n) => Number.isInteger(n) && n >= 1 && n <= 99))
      throw bad("כמות קרטונים מומלצת חייבת להיות בין 1 ל-99");
    patch.cartons = { 2: c[2], 3: c[3], 4: c[4] };
  }
  if (b.stage !== undefined) {
    if (!STAGES.includes(b.stage as Stage)) throw bad("שלב לא מוכר");
    if (b.stage === "ordering") {
      const count = (sql: string) => (db.prepare(sql).get() as { c: number }).c;
      if (!count(`SELECT COUNT(*) c FROM models m WHERE ${ORDERABLE}`))
        throw bad("אי אפשר לפתוח הזמנות: אין דגמים מאושרים עם כמות זוגות בקרטון");
      if (!count(`SELECT COUNT(*) c FROM stores WHERE active = 1`))
        throw bad("אי אפשר לפתוח הזמנות: לא הוגדרו חנויות");
    }
    patch.stage = b.stage;
  }
  saveSeason(patch);
  return { season: getSeason() };
});

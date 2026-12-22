import { bad, readJson, requireAdmin, route } from "@/lib/api-utils";
import { getSeason, saveSeason } from "@/lib/season";
import type { Season } from "@/lib/types";

const whole = (n: unknown, min: number, max: number) => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;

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
  if (b.param22 !== undefined) patch.param22 = String(b.param22 ?? "").trim().slice(0, 300) || null;
  if (b.open !== undefined) patch.open = !!b.open;
  if (b.rules !== undefined) {
    const { cartons: c, crowdedAbove, fewUpTo } = b.rules;
    if (![c?.[2], c?.[3], c?.[4]].every((n) => whole(n, 1, 99))) throw bad("כמות קרטונים חייבת להיות בין 1 ל-99");
    if (!whole(crowdedAbove, 1, 999) || !whole(fewUpTo, 0, 999) || fewUpTo >= crowdedAbove)
      throw bad('"מעט דגמים" חייב להיות קטן מ"הרבה דגמים"');
    patch.rules = { cartons: { 2: c[2], 3: c[3], 4: c[4] }, crowdedAbove, fewUpTo };
  }
  saveSeason(patch);
  return { season: getSeason() };
});

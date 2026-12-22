import { bad, readJson, requireAdmin, route } from "@/lib/api-utils";
import { importItems, type ItemInput } from "@/lib/catalog";

const text = (v: unknown, max = 300) => String(v ?? "").trim().slice(0, max) || null;

/** Items already parsed and previewed in the browser (see lib/catalogImport). */
export const POST = route(async (req: Request) => {
  await requireAdmin();
  const { items } = await readJson<{ items?: Record<string, unknown>[] }>(req);
  if (!Array.isArray(items) || !items.length || items.length > 5000)
    throw bad("יש לשלוח בין 1 ל-5,000 דגמים");
  const clean = items.map((it): ItemInput => {
    const code = text(it.code, 100);
    const name = text(it.name);
    if (!code && !name) throw bad("לכל שורה חייב להיות קוד או שם");
    const pairs = it.pairs ? Number(it.pairs) : null;
    if (pairs !== null && (!Number.isInteger(pairs) || pairs < 1 || pairs > 10000))
      throw bad(`זוגות בקרטון לא תקין עבור ${code || name}`);
    return {
      code,
      name,
      pairs,
      brand: text(it.brand),
      category: text(it.category),
      gender: text(it.gender),
      sizes: text(it.sizes),
      notes: text(it.notes, 2000),
      series: text(it.series),
      param22: text(it.param22),
      skus: Array.isArray(it.skus) ? it.skus.map(String).slice(0, 200) : [],
    };
  });
  return importItems(clean);
});

import { bad, readJson, requireAdmin, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { createModel } from "@/lib/modelWrite";
import { IN_FILTER } from "@/lib/season";

/** The whole catalog, hidden and filtered-out items included. */
export const GET = route(async () => {
  await requireAdmin();
  const images = imagesByModel();
  const models = db
    .prepare(
      `SELECT m.*, ${IN_FILTER} AS inFilter, (SELECT COUNT(*) FROM ratings r WHERE r.model_id = m.id) AS ratingCount
         FROM models m ORDER BY m.category, m.gender, m.sku, m.created_at`
    )
    .all() as { id: string }[];
  return { models: models.map((m) => ({ ...m, images: images.get(m.id) ?? [] })) };
});

export const POST = route(async (req: Request) => {
  await requireAdmin();
  const body = await readJson(req);
  if (!String(body.name ?? "").trim()) throw bad("שם דגם הוא שדה חובה");
  return { id: createModel(body) };
});

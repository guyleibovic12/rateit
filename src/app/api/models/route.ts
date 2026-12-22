import { bad, readJson, requireAdmin, requireUser, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { createModel } from "@/lib/modelWrite";
import { db } from "@/lib/db";

/**
 * The rating catalog. Raters never receive the buyer's decision or other
 * people's scores, so neither can sway a vote. Admins may ask for everything.
 */
export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const full = new URL(req.url).searchParams.get("all") === "1";
  if (full) await requireAdmin();
  const images = imagesByModel();
  const models = db
    .prepare(
      `SELECT ${
        full
          ? "m.*, (SELECT COUNT(*) FROM ratings x WHERE x.model_id = m.id) AS ratingCount"
          : "m.id, m.sku, m.name, m.brand, m.category, m.gender, m.sizes, m.notes"
      }, r.score AS myRating
       FROM models m LEFT JOIN ratings r ON r.model_id = m.id AND r.user_id = ?
       ${full ? "" : "WHERE m.active = 1"}
       ORDER BY m.category, m.gender, m.sku, m.created_at`
    )
    .all(user.id) as { id: string }[];
  return { models: models.map((m) => ({ ...m, images: images.get(m.id) ?? [] })) };
});

export const POST = route(async (req: Request) => {
  await requireAdmin();
  const body = await readJson(req);
  if (!String(body.name ?? "").trim()) throw bad("שם דגם הוא שדה חובה");
  return { id: createModel(body) };
});

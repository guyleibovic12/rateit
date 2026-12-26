import { bad, readJson, requireAdmin, requireUser, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { createModel } from "@/lib/modelWrite";
import { db } from "@/lib/db";
import { groupShoes, joinCodes } from "@/lib/item-codes";
import { IN_FILTER, VISIBLE } from "@/lib/season";

/**
 * The rating catalog. Raters never receive other people's scores, so those
 * cannot sway a vote. The manager's site asks for everything.
 */
export const GET = route(async (req: Request) => {
  const full = new URL(req.url).searchParams.get("all") === "1";
  const userId = full ? (await requireAdmin(), null) : (await requireUser()).id;
  const images = imagesByModel();
  const models = db
    .prepare(
      `SELECT ${
        full
          ? `m.*, ${IN_FILTER} AS inFilter, (SELECT COUNT(*) FROM ratings x WHERE x.model_id = m.id) AS ratingCount`
          : "m.id, m.sku, m.name, m.brand, m.category, m.gender, m.sizes, m.notes"
      }, r.score AS myRating
       FROM models m LEFT JOIN ratings r ON r.model_id = m.id AND r.user_id = ?
       ${full ? "" : `WHERE ${VISIBLE}`}
       ORDER BY m.category, m.gender, m.sku, m.created_at`
    )
    .all(userId) as { id: string; sku: string | null; sizes: string | null; myRating: number | null }[];
  if (!full) {
    // B and S are size ranges of the same shoe, so it is rated once.
    return {
      models: groupShoes(models).map((group) => ({
        ...group[0],
        sku: joinCodes(group),
        sizes: [...new Set(group.map((m) => m.sizes).filter(Boolean))].join(", ") || null,
        myRating: group.find((m) => m.myRating !== null)?.myRating ?? null,
        images: images.get(group[0].id) ?? [],
      })),
    };
  }
  return { models: models.map((m) => ({ ...m, images: images.get(m.id) ?? [] })) };
});

export const POST = route(async (req: Request) => {
  await requireAdmin();
  const body = await readJson(req);
  if (!String(body.name ?? "").trim()) throw bad("שם דגם הוא שדה חובה");
  return { id: createModel(body) };
});

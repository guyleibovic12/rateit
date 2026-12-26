import { requireUser, route } from "@/lib/api-utils";
import { imagesByModel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { groupShoes, joinCodes } from "@/lib/item-codes";
import { VISIBLE } from "@/lib/season";

/** The rating catalog. Raters never receive other people's scores, so those cannot sway a vote. */
export const GET = route(async () => {
  const user = await requireUser();
  const images = imagesByModel();
  const models = db
    .prepare(
      `SELECT m.id, m.sku, m.name, m.brand, m.category, m.gender, m.sizes, m.notes, r.score AS myRating
         FROM models m LEFT JOIN ratings r ON r.model_id = m.id AND r.user_id = ?
        WHERE ${VISIBLE}
        ORDER BY m.category, m.gender, m.sku, m.created_at`
    )
    .all(user.id) as { id: string; sku: string | null; sizes: string | null; myRating: number | null }[];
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
});

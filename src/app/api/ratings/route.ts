import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { bad, handleApiError, requireUser, route } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { requireRatingOpen, VISIBLE } from "@/lib/season";

/** When each of my ratings was given. The scores themselves come with /api/models. */
export const GET = route(async () => {
  const user = await requireUser();
  return {
    ratings: db
      .prepare(`SELECT model_id AS modelId, updated_at FROM ratings WHERE user_id = ? ORDER BY updated_at DESC`)
      .all(user.id),
  };
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    requireRatingOpen();
    const body = await req.json();

    const modelId = String(body.modelId || "");
    const score = Number(body.score);

    if (!modelId) throw bad("חובה לציין דגם");
    if (!Number.isInteger(score) || score < 1 || score > 4) {
      throw bad("ציון חייב להיות בין 1 ל-4");
    }

    const model = db.prepare(`SELECT m.id FROM models m WHERE m.id = ? AND ${VISIBLE}`).get(modelId);
    if (!model) throw bad("דגם לא נמצא");

    const existing = db
      .prepare(`SELECT id FROM ratings WHERE user_id = ? AND model_id = ?`)
      .get(user.id, modelId) as { id: string } | undefined;

    if (existing) {
      db.prepare(
        `UPDATE ratings SET score = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(score, existing.id);
    } else {
      db.prepare(
        `INSERT INTO ratings (id, user_id, model_id, score) VALUES (?, ?, ?, ?)`
      ).run(randomUUID(), user.id, modelId, score);
    }

    db.prepare(`UPDATE users SET last_model_id = ?, last_seen_at = datetime('now') WHERE id = ?`).run(
      modelId,
      user.id
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await requireUser();
    requireRatingOpen();
    const body = await req.json();
    const modelId = String(body.modelId || "");
    if (!modelId) throw bad("חובה לציין דגם");

    db.prepare(`DELETE FROM ratings WHERE user_id = ? AND model_id = ?`).run(user.id, modelId);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

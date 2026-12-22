import fs from "node:fs/promises";
import path from "node:path";
import { bad, readJson, requireAdmin, route } from "@/lib/api-utils";
import { handOverPhotos } from "@/lib/catalog";
import { db, uploadsDir } from "@/lib/db";
import { updateModel } from "@/lib/modelWrite";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route(async (req: Request, { params }: Ctx) => {
  await requireAdmin();
  updateModel((await params).id, await readJson(req));
});

export const DELETE = route(async (_req: Request, { params }: Ctx) => {
  await requireAdmin();
  const { id } = await params;
  if (db.prepare(`SELECT 1 FROM order_items WHERE model_id = ? AND cartons > 0`).get(id))
    throw bad("הדגם כבר הוזמן על ידי סניף. אפשר להשבית אותו במקום למחוק.");
  handOverPhotos(id);
  const files = db.prepare(`SELECT filename FROM images WHERE model_id = ?`).all(id) as { filename: string }[];
  db.transaction(() => {
    db.prepare(`DELETE FROM order_items WHERE model_id = ?`).run(id);
    db.prepare(`DELETE FROM models WHERE id = ?`).run(id);
  })();
  for (const f of files) await fs.unlink(path.join(uploadsDir, f.filename)).catch(() => {});
});

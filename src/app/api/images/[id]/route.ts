import { readJson, requireAdmin, route } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { deleteFile } from "@/lib/files";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route(async (req: Request, { params }: Ctx) => {
  await requireAdmin();
  const { modelId } = await readJson(req);
  db.prepare(`UPDATE images SET model_id = ? WHERE id = ?`).run(modelId ? String(modelId) : null, (await params).id);
});

export const DELETE = route(async (_req: Request, { params }: Ctx) => {
  await requireAdmin();
  const { id } = await params;
  const image = db.prepare(`SELECT filename FROM images WHERE id = ?`).get(id) as { filename: string } | undefined;
  if (!image) return;
  await deleteFile(image.filename);
  db.prepare(`DELETE FROM images WHERE id = ?`).run(id);
});

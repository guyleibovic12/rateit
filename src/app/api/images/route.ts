import { bad, requireAdmin, route } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { ingestPhotos } from "@/lib/imageIngest";

export const GET = route(async () => {
  await requireAdmin();
  return { images: db.prepare(`SELECT * FROM images ORDER BY created_at DESC`).all() };
});

export const POST = route(async (req: Request) => {
  await requireAdmin();
  const form = await req.formData();
  const modelId = form.get("modelId");
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (!files.length) throw bad("לא נבחרו תמונות");
  return ingestPhotos(files, typeof modelId === "string" && modelId ? modelId : null);
});

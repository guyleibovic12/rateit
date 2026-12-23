import { randomUUID } from "node:crypto";
import { db } from "./db";
import { slugFilename } from "./api-utils";
import { allModelRefs, buildPhotoMatcher } from "./catalog";
import { deleteFile, saveFile } from "./files";
import { isImageName, MAX_IMAGE_SIZE } from "./photo-rules";

export interface IngestResult {
  assigned: number;
  unassigned: number;
  skipped: number;
}

/**
 * Links every uploaded photo to its item by file name (or to `modelId` when
 * given). Uploading a file with the same name again replaces the earlier photo.
 */
export async function ingestPhotos(files: File[], modelId: string | null): Promise<IngestResult> {
  const match = buildPhotoMatcher(allModelRefs());
  const result: IngestResult = { assigned: 0, unassigned: 0, skipped: 0 };
  for (const file of files) {
    if (!isImageName(file.name) || file.size > MAX_IMAGE_SIZE) {
      result.skipped++;
      continue;
    }
    const filename = slugFilename(file.name);
    await saveFile(filename, new Uint8Array(await file.arrayBuffer()));

    const target = modelId ?? match(file.name);
    const old = db
      .prepare(`SELECT id, filename FROM images WHERE original_name = ? AND model_id IS ?`)
      .get(file.name, target) as { id: string; filename: string } | undefined;
    if (old) {
      db.prepare(`UPDATE images SET filename = ? WHERE id = ?`).run(filename, old.id);
      await deleteFile(old.filename);
    } else {
      db.prepare(`INSERT INTO images (id, model_id, original_name, filename) VALUES (?, ?, ?, ?)`)
        .run(randomUUID(), target, file.name, filename);
    }
    if (target) result.assigned++;
    else result.unassigned++;
  }
  return result;
}

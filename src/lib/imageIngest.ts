import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import AdmZip from "adm-zip";
import { db, uploadsDir } from "./db";
import { bad, slugFilename } from "./api-utils";
import { allModelRefs, buildPhotoMatcher } from "./catalog";

const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif", "avif", "bmp"]);
const MAX_IMAGE_SIZE = 15 * 1024 * 1024;

const isZipName = (name: string) => name.toLowerCase().endsWith(".zip");

export interface IngestResult {
  assigned: number;
  unassigned: number;
  skipped: number;
}

/**
 * Takes one uploaded file, a photo or a ZIP of photos, and links every photo to
 * its item by file name (or to `modelId` when given). Uploading a file with the
 * same name again replaces the earlier photo.
 */
export async function ingestUpload(
  originalName: string,
  buffer: Buffer,
  modelId: string | null
): Promise<IngestResult> {
  const match = buildPhotoMatcher(allModelRefs());
  const insert = db.prepare(
    `INSERT INTO images (id, model_id, original_name, filename) VALUES (?, ?, ?, ?)`
  );
  const previous = db.prepare(
    `SELECT id, filename FROM images WHERE original_name = ? AND model_id IS ?`
  );
  const replace = db.prepare(`UPDATE images SET filename = ? WHERE id = ?`);
  const result: IngestResult = { assigned: 0, unassigned: 0, skipped: 0 };

  async function processImage(name: string, data: Buffer) {
    const ext = name.split(".").pop()?.toLowerCase() || "";
    if (!ALLOWED_EXTENSIONS.has(ext) || data.length > MAX_IMAGE_SIZE) {
      result.skipped++;
      return;
    }
    const filename = slugFilename(name);
    await fs.writeFile(path.join(uploadsDir, filename), data);

    const target = modelId ?? match(name);
    const old = previous.get(name, target) as { id: string; filename: string } | undefined;
    if (old) {
      replace.run(filename, old.id);
      await fs.unlink(path.join(uploadsDir, old.filename)).catch(() => {});
    } else {
      insert.run(randomUUID(), target, name, filename);
    }
    if (target) result.assigned++;
    else result.unassigned++;
  }

  if (!isZipName(originalName)) {
    await processImage(originalName, buffer);
    return result;
  }

  let entries: AdmZip.IZipEntry[];
  try {
    entries = new AdmZip(buffer).getEntries();
  } catch {
    throw bad("קובץ ה-ZIP פגום או לא נתמך");
  }
  for (const entry of entries) {
    const name = path.basename(entry.entryName);
    if (entry.isDirectory || entry.entryName.includes("__MACOSX")) continue;
    if (name.startsWith(".") || /^thumbs\.db$/i.test(name)) continue;
    await processImage(name, entry.getData());
  }
  return result;
}

export const mergeIngestResults = (a: IngestResult, b: IngestResult): IngestResult => ({
  assigned: a.assigned + b.assigned,
  unassigned: a.unassigned + b.unassigned,
  skipped: a.skipped + b.skipped,
});

import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import AdmZip from "adm-zip";
import { db, uploadsDir } from "./db";
import { slugFilename } from "./api-utils";
import type { Model } from "./types";

const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif"]);
const MAX_IMAGE_SIZE = 15 * 1024 * 1024;

export function isZipName(name: string): boolean {
  return name.toLowerCase().endsWith(".zip");
}

export interface IngestResult {
  assigned: number;
  unassigned: number;
  skipped: number;
  total: number;
}

/**
 * Ingests one uploaded "thing" — either a single image buffer, or a zip
 * buffer whose image entries are each matched/saved individually.
 */
export async function ingestUpload(originalName: string, buffer: Buffer, modelId: string | null): Promise<IngestResult> {
  const models = db.prepare(`SELECT * FROM models`).all() as Model[];
  const insert = db.prepare(
    `INSERT INTO images (id, model_id, original_name, filename, sort_order) VALUES (?, ?, ?, ?, ?)`
  );

  const result: IngestResult = { assigned: 0, unassigned: 0, skipped: 0, total: 0 };

  function normalize(s: string): string {
    return s.trim().toLowerCase().replace(/[\s_-]+/g, " ");
  }

  async function processImage(name: string, data: Buffer) {
    const ext = name.split(".").pop()?.toLowerCase() || "";
    if (!ALLOWED_EXTENSIONS.has(ext) || data.length > MAX_IMAGE_SIZE) {
      result.skipped++;
      return;
    }

    const storedName = slugFilename(name);
    await fs.writeFile(path.join(uploadsDir, storedName), data);

    let targetModel = modelId;
    if (!targetModel) {
      const baseName = normalize(name.replace(/\.[^.]+$/, ""));
      const match = models.find(
        (m) =>
          (m.sku && normalize(m.sku) === baseName) ||
          normalize(m.name) === baseName ||
          (m.sku && baseName.includes(normalize(m.sku))) ||
          baseName.includes(normalize(m.name))
      );
      targetModel = match ? match.id : null;
    }

    insert.run(randomUUID(), targetModel, name, storedName, 0);
    if (targetModel) result.assigned++;
    else result.unassigned++;
  }

  if (isZipName(originalName)) {
    const zip = new AdmZip(buffer);
    const entries = zip.getEntries();

    for (const entry of entries) {
      if (entry.isDirectory) continue;
      const entryName = path.basename(entry.entryName);
      if (entryName.startsWith(".") || /^thumbs\.db$/i.test(entryName)) continue;
      result.total++;
      await processImage(entryName, entry.getData());
    }
  } else {
    result.total++;
    await processImage(originalName, buffer);
  }

  return result;
}

export function mergeIngestResults(a: IngestResult, b: IngestResult): IngestResult {
  return {
    assigned: a.assigned + b.assigned,
    unassigned: a.unassigned + b.unassigned,
    skipped: a.skipped + b.skipped,
    total: a.total + b.total,
  };
}

import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import AdmZip from "adm-zip";
import { db, uploadsDir } from "@/lib/db";
import { requireAdmin, handleApiError, slugFilename } from "@/lib/api-utils";
import type { Model, ModelImage } from "@/lib/types";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif"]);
const MAX_SIZE = 15 * 1024 * 1024;

function normalize(s: string): string {
  return s.trim().toLowerCase().replace(/[\s_-]+/g, " ");
}

function isZipFile(file: File): boolean {
  return (
    file.name.toLowerCase().endsWith(".zip") ||
    file.type === "application/zip" ||
    file.type === "application/x-zip-compressed"
  );
}

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();
    const unassignedOnly = req.nextUrl.searchParams.get("unassigned") === "1";

    const images = db
      .prepare(
        unassignedOnly
          ? `SELECT * FROM images WHERE model_id IS NULL ORDER BY created_at DESC`
          : `SELECT * FROM images ORDER BY created_at DESC`
      )
      .all() as ModelImage[];

    return NextResponse.json({ images });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();

    const formData = await req.formData();
    const explicitModelId = formData.get("modelId");
    const modelId = typeof explicitModelId === "string" && explicitModelId ? explicitModelId : null;

    const files = formData.getAll("files").filter((f): f is File => f instanceof File);
    if (files.length === 0) throw new Error("לא נבחרו תמונות");

    const models = db.prepare(`SELECT * FROM models`).all() as Model[];

    const insert = db.prepare(
      `INSERT INTO images (id, model_id, original_name, filename, sort_order) VALUES (?, ?, ?, ?, ?)`
    );

    let assigned = 0;
    let unassigned = 0;
    let skipped = 0;

    async function processImage(originalName: string, buffer: Buffer, mimeType: string | null) {
      const ext = originalName.split(".").pop()?.toLowerCase() || "";
      if (mimeType && !ALLOWED_TYPES.has(mimeType)) {
        if (!ALLOWED_EXTENSIONS.has(ext)) {
          skipped++;
          return;
        }
      } else if (!ALLOWED_EXTENSIONS.has(ext)) {
        skipped++;
        return;
      }
      if (buffer.length > MAX_SIZE) {
        skipped++;
        return;
      }

      const storedName = slugFilename(originalName);
      await fs.writeFile(path.join(uploadsDir, storedName), buffer);

      let targetModel = modelId;
      if (!targetModel) {
        const baseName = normalize(originalName.replace(/\.[^.]+$/, ""));
        const match = models.find(
          (m) =>
            (m.sku && normalize(m.sku) === baseName) ||
            normalize(m.name) === baseName ||
            (m.sku && baseName.includes(normalize(m.sku))) ||
            baseName.includes(normalize(m.name))
        );
        targetModel = match ? match.id : null;
      }

      insert.run(randomUUID(), targetModel, originalName, storedName, 0);
      if (targetModel) assigned++;
      else unassigned++;
    }

    let totalEntries = 0;

    for (const file of files) {
      if (isZipFile(file)) {
        const zipBuffer = Buffer.from(await file.arrayBuffer());
        const zip = new AdmZip(zipBuffer);
        const entries = zip.getEntries();

        for (const entry of entries) {
          if (entry.isDirectory) continue;
          // use only the filename, ignore the folder path inside the zip
          const originalName = path.basename(entry.entryName);
          if (originalName.startsWith(".") || /^thumbs\.db$/i.test(originalName)) {
            continue;
          }
          totalEntries++;
          const buffer = entry.getData();
          await processImage(originalName, buffer, null);
        }
      } else {
        totalEntries++;
        const buffer = Buffer.from(await file.arrayBuffer());
        await processImage(file.name, buffer, file.type);
      }
    }

    return NextResponse.json({ assigned, unassigned, skipped, total: totalEntries });
  } catch (err) {
    return handleApiError(err);
  }
}

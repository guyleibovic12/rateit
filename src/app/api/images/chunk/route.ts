import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { tmpUploadsDir } from "@/lib/db";
import { requireAdmin, handleApiError } from "@/lib/api-utils";
import { ingestUpload } from "@/lib/imageIngest";

// An uploadId comes from the client (crypto.randomUUID()) and is used only
// as a filename component — validate it strictly to prevent path traversal.
const SAFE_ID = /^[a-f0-9-]{10,80}$/i;

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();

    const formData = await req.formData();
    const uploadId = String(formData.get("uploadId") || "");
    const chunkIndex = Number(formData.get("chunkIndex"));
    const totalChunks = Number(formData.get("totalChunks"));
    const originalName = String(formData.get("originalName") || "");
    const explicitModelId = formData.get("modelId");
    const modelId = typeof explicitModelId === "string" && explicitModelId ? explicitModelId : null;
    const chunk = formData.get("chunk");

    if (!SAFE_ID.test(uploadId)) throw new Error("uploadId לא תקין");
    if (!originalName) throw new Error("חובה לציין שם קובץ");
    if (!Number.isInteger(chunkIndex) || !Number.isInteger(totalChunks) || totalChunks < 1) {
      throw new Error("פרמטרים לא תקינים");
    }
    if (!(chunk instanceof File)) throw new Error("חסר נתח קובץ");

    const tmpPath = path.join(tmpUploadsDir, uploadId);
    const buffer = Buffer.from(await chunk.arrayBuffer());

    if (chunkIndex === 0) {
      await fs.writeFile(tmpPath, buffer);
    } else {
      await fs.appendFile(tmpPath, buffer);
    }

    const isLastChunk = chunkIndex === totalChunks - 1;
    if (!isLastChunk) {
      return NextResponse.json({ ok: true, received: chunkIndex });
    }

    const fullBuffer = await fs.readFile(tmpPath);
    const result = await ingestUpload(originalName, fullBuffer, modelId);
    await fs.unlink(tmpPath).catch(() => {});

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

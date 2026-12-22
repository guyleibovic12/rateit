import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, handleApiError } from "@/lib/api-utils";
import { ingestUpload, mergeIngestResults, type IngestResult } from "@/lib/imageIngest";
import type { ModelImage } from "@/lib/types";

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

    let result: IngestResult = { assigned: 0, unassigned: 0, skipped: 0, total: 0 };
    for (const file of files) {
      const buffer = Buffer.from(await file.arrayBuffer());
      result = mergeIngestResults(result, await ingestUpload(file.name, buffer, modelId));
    }

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

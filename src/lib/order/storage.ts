import fs from "node:fs/promises";
import path from "node:path";
import { tmpUploadsDir, uploadsDir } from "@/lib/db";

// Local-disk replacement for the Cloudflare R2 bucket the ordering app used.
// Photos live beside the rating images in DATA_DIR/uploads; archives and
// in-flight multipart parts live in DATA_DIR/tmp-uploads.

const archivesDir = path.join(tmpUploadsDir, "archives");
const multipartDir = path.join(tmpUploadsDir, "multipart");

export const photoPath = (filename: string) => path.join(uploadsDir, filename);
export const archivePath = (id: string) => path.join(archivesDir, `${id}.zip`);
const partsDir = (uploadId: string) => path.join(multipartDir, uploadId);
const partPath = (uploadId: string, part: number) =>
  path.join(partsDir(uploadId), String(part).padStart(6, "0"));

export async function writePhoto(filename: string, data: Uint8Array) {
  await fs.writeFile(photoPath(filename), data);
}

export async function removePhoto(filename: string) {
  await fs.unlink(photoPath(filename)).catch(() => {});
}

export async function writeArchive(id: string, data: Uint8Array) {
  await fs.mkdir(archivesDir, { recursive: true });
  await fs.writeFile(archivePath(id), data);
}

export async function removeArchive(id: string) {
  await fs.unlink(archivePath(id)).catch(() => {});
}

export async function writePart(uploadId: string, part: number, data: Uint8Array) {
  await fs.mkdir(partsDir(uploadId), { recursive: true });
  await fs.writeFile(partPath(uploadId, part), data);
}

/** Concatenate the uploaded parts, in order, into their final file. */
export async function assembleParts(uploadId: string, count: number, destination: string) {
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, new Uint8Array(0));
  for (let part = 1; part <= count; part++) {
    await fs.appendFile(destination, await fs.readFile(partPath(uploadId, part)));
  }
  await fs.rm(partsDir(uploadId), { recursive: true, force: true });
}

export async function discardParts(uploadId: string) {
  await fs.rm(partsDir(uploadId), { recursive: true, force: true });
}

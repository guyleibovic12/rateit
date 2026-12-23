// Where photos are kept: a folder on the server's disk.
import fs from "node:fs/promises";
import path from "node:path";
import { uploadsDir } from "./db";

export const saveFile = (name: string, data: Uint8Array) => fs.writeFile(path.join(uploadsDir, name), data);
export const deleteFile = (name: string) => fs.unlink(path.join(uploadsDir, name)).catch(() => {});

/** The file's bytes, or null when there is no such file. */
export async function readFile(name: string): Promise<Uint8Array<ArrayBuffer> | null> {
  if (name.includes("..") || /[\\/]/.test(name)) return null;
  try {
    return new Uint8Array(await fs.readFile(path.join(uploadsDir, name)));
  } catch (e) {
    if ((e as { code?: string }).code === "ENOENT") return null;
    throw e;
  }
}

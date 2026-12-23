// Where photos are kept: in the Durable Object's database, cut into parts because
// a single row is limited in size.
import { db } from "./db";

const PART = 1_500_000;

export async function saveFile(name: string, data: Uint8Array) {
  const add = db.prepare(`INSERT INTO files (name, part, data) VALUES (?, ?, ?)`);
  db.transaction(() => {
    for (let part = 0; part * PART < data.length; part++) add.run(name, part, data.slice(part * PART, (part + 1) * PART));
  })();
}

export async function deleteFile(name: string) {
  db.prepare(`DELETE FROM files WHERE name = ?`).run(name);
}

/** The file's bytes, or null when there is no such file. */
export async function readFile(name: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const parts = db.prepare(`SELECT data FROM files WHERE name = ? ORDER BY part`).all(name) as { data: ArrayBuffer }[];
  return parts.length ? new Uint8Array(await new Blob(parts.map((p) => p.data)).arrayBuffer()) : null;
}

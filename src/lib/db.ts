import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { setupSchema } from "./schema";

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const uploadsDir = UPLOADS_DIR;

declare global {
  var __rateitDb: Database.Database | undefined;
}

function init(): Database.Database {
  const db = new Database(path.join(DATA_DIR, "rateit.db"));
  db.pragma("busy_timeout = 5000");
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  setupSchema(db);
  return db;
}

export const db = globalThis.__rateitDb ?? init();

if (process.env.NODE_ENV !== "production") {
  globalThis.__rateitDb = db;
}

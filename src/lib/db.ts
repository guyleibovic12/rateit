import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const TMP_UPLOADS_DIR = path.join(DATA_DIR, "tmp-uploads");

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(TMP_UPLOADS_DIR, { recursive: true });

export const uploadsDir = UPLOADS_DIR;
export const tmpUploadsDir = TMP_UPLOADS_DIR;

declare global {
  var __rateitDb: Database.Database | undefined;
}

function init(): Database.Database {
  const db = new Database(path.join(DATA_DIR, "rateit.db"));
  db.pragma("busy_timeout = 5000");
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      name_key TEXT,
      role TEXT NOT NULL DEFAULT 'rater',
      is_anonymous INTEGER NOT NULL DEFAULT 0,
      last_model_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_name_key ON users(name_key) WHERE name_key IS NOT NULL;

    CREATE TABLE IF NOT EXISTS models (
      id TEXT PRIMARY KEY,
      sku TEXT,
      name TEXT NOT NULL,
      brand TEXT,
      category TEXT,
      notes TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_models_sku ON models(sku) WHERE sku IS NOT NULL AND sku != '';

    CREATE TABLE IF NOT EXISTS images (
      id TEXT PRIMARY KEY,
      model_id TEXT REFERENCES models(id) ON DELETE CASCADE,
      original_name TEXT,
      filename TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_images_model ON images(model_id);

    CREATE TABLE IF NOT EXISTS ratings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      model_id TEXT NOT NULL REFERENCES models(id) ON DELETE CASCADE,
      score INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, model_id)
    );

    CREATE INDEX IF NOT EXISTS idx_ratings_user ON ratings(user_id);
    CREATE INDEX IF NOT EXISTS idx_ratings_model ON ratings(model_id);

    -- ── Franchise ordering (merged from papaya-franchise-orders-2027) ──
    -- A model is orderable when it has pairs set (see catalog query in api/order).
    -- sku holds the papaya model-color code (e.g. 123456-001).

    CREATE TABLE IF NOT EXISTS stores (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      salt TEXT NOT NULL,
      hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS store_sessions (
      token TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      store_id TEXT PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE,
      store_name TEXT NOT NULL,
      lines TEXT NOT NULL,
      updated INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS drafts (
      store_id TEXT PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE,
      choices TEXT NOT NULL,
      updated INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS login_attempts (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      until INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS upload_sessions (
      id TEXT PRIMARY KEY,
      target TEXT NOT NULL,
      name TEXT NOT NULL,
      size INTEGER NOT NULL,
      kind TEXT NOT NULL,
      created INTEGER NOT NULL
    );
  `);

  // Columns added when the order catalog and photo matching were merged into
  // the rating catalog. ALTER is only run when the column is missing.
  addColumns("models", {
    description: "TEXT",
    family: "TEXT",
    gender: "TEXT",
    sizes: "TEXT",
    pairs: "INTEGER",
    series: "TEXT",
    skus: "TEXT",
  });
  addColumns("images", {
    code: "TEXT",
    updated: "INTEGER",
  });
  db.exec(`CREATE INDEX IF NOT EXISTS idx_images_code ON images(code) WHERE code IS NOT NULL;`);

  function addColumns(table: string, columns: Record<string, string>) {
    const existing = new Set(
      (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
    );
    for (const [name, type] of Object.entries(columns)) {
      if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
    }
  }

  return db;
}

export const db = globalThis.__rateitDb ?? init();

if (process.env.NODE_ENV !== "production") {
  globalThis.__rateitDb = db;
}

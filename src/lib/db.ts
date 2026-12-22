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

    -- One session table for every role. Only a hash of the token is stored.
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      store_id TEXT REFERENCES stores(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0,
      store_until INTEGER
    );

    CREATE TABLE IF NOT EXISTS login_attempts (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      until INTEGER NOT NULL
    );

    -- Season settings: name, open, deadline, draft rules.
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stores (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      salt TEXT NOT NULL,
      hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );

    -- What a store is working on now. Cartons = 0 means "decided not to order".
    CREATE TABLE IF NOT EXISTS draft_items (
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      model_id TEXT NOT NULL REFERENCES models(id) ON DELETE CASCADE,
      cartons INTEGER NOT NULL,
      PRIMARY KEY (store_id, model_id)
    );

    -- What a store has actually submitted. Pairs per carton are frozen at submission.
    CREATE TABLE IF NOT EXISTS store_orders (
      store_id TEXT PRIMARY KEY REFERENCES stores(id) ON DELETE RESTRICT,
      submitted_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS order_items (
      store_id TEXT NOT NULL REFERENCES store_orders(store_id) ON DELETE CASCADE,
      model_id TEXT NOT NULL REFERENCES models(id) ON DELETE RESTRICT,
      cartons INTEGER NOT NULL,
      pairs INTEGER NOT NULL,
      PRIMARY KEY (store_id, model_id)
    );
    CREATE INDEX IF NOT EXISTS idx_order_items_model ON order_items(model_id);
  `);

  // Columns added to databases created before rating and ordering became one flow.
  addColumns("models", {
    gender: "TEXT",
    sizes: "TEXT",
    pairs: "INTEGER", // pairs per carton; required before a model can be ordered
    series: "TEXT",
    skus: "TEXT", // JSON array of size-level SKUs
    param22: "TEXT", // Priority parameter 22, the audience ("חרדי")
  });
  addColumns("sessions", { is_admin: "INTEGER NOT NULL DEFAULT 0", store_until: "INTEGER" });
  // What was suggested, and why, stays next to what was finally ordered.
  const suggestion = { score: "INTEGER", suggested: "INTEGER", reason: "TEXT" };
  addColumns("draft_items", suggestion);
  addColumns("order_items", suggestion);
  addColumns("store_orders", { by_name: "TEXT" });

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

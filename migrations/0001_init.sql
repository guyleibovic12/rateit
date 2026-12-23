CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT,
  role TEXT NOT NULL DEFAULT 'rater',
  is_anonymous INTEGER NOT NULL DEFAULT 0,
  last_model_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX idx_users_name_key ON users(name_key) WHERE name_key IS NOT NULL;

CREATE TABLE models (
  id TEXT PRIMARY KEY,
  sku TEXT,
  name TEXT NOT NULL,
  brand TEXT,
  category TEXT,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX idx_models_sku ON models(sku) WHERE sku IS NOT NULL AND sku != '';

CREATE TABLE images (
  id TEXT PRIMARY KEY,
  model_id TEXT REFERENCES models(id) ON DELETE CASCADE,
  original_name TEXT,
  filename TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_images_model ON images(model_id);

CREATE TABLE ratings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  model_id TEXT NOT NULL REFERENCES models(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, model_id)
);
CREATE INDEX idx_ratings_user ON ratings(user_id);
CREATE INDEX idx_ratings_model ON ratings(model_id);

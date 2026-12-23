import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Model, ModelImage, Rating } from "../src/lib/types";
import { IMAGE_MIME, MAX_IMAGE_SIZE, fileExtension } from "../src/lib/imageFormats";
import {
  clearSession,
  fail,
  getCurrentUser,
  loginOrCreateUser,
  requireAdmin,
  requireUser,
  setSession,
  type Env,
} from "./auth";

const app = new Hono<{ Bindings: Env }>().basePath("/api");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IMPORT_ROWS = 200;

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: "שגיאת שרת" }, 500);
});
app.notFound((c) => c.json({ error: "לא נמצא" }, 404));

function text(value: unknown): string | null {
  return value === undefined || value === null ? null : String(value).trim() || null;
}

// ─── Auth ────────────────────────────────────────────────────────────────

app.post("/auth/login", async (c) => {
  const body = await c.req.json<{ name?: unknown }>().catch(() => ({ name: "" }));
  const user = await loginOrCreateUser(c.env, typeof body.name === "string" ? body.name : "");
  setSession(c, user.id);
  return c.json({ user });
});

app.post("/auth/logout", (c) => {
  clearSession(c);
  return c.json({ ok: true });
});

app.get("/auth/me", async (c) => c.json({ user: await getCurrentUser(c) }));

app.post("/state", async (c) => {
  const user = await requireUser(c);
  const body = await c.req.json<{ modelId?: unknown }>();
  await c.env.DB.prepare(
    `UPDATE users SET last_model_id = ?, last_seen_at = datetime('now') WHERE id = ?`
  )
    .bind(text(body.modelId), user.id)
    .run();
  return c.json({ ok: true });
});

// ─── Models ──────────────────────────────────────────────────────────────

app.get("/models", async (c) => {
  const user = await requireUser(c);
  const isAdmin = user.role === "admin";
  const db = c.env.DB;

  const [models, images, myRatings, stats] = await db.batch([
    db.prepare(`SELECT * FROM models WHERE active = 1 ORDER BY created_at, rowid`),
    db.prepare(
      `SELECT model_id, filename FROM images WHERE model_id IS NOT NULL ORDER BY sort_order, rowid`
    ),
    db.prepare(`SELECT model_id, score FROM ratings WHERE user_id = ?`).bind(user.id),
    db.prepare(
      isAdmin
        ? `SELECT model_id, COUNT(*) AS count, AVG(score) AS avg FROM ratings GROUP BY model_id`
        : `SELECT 1 WHERE 0`
    ),
  ]);

  const imagesByModel = new Map<string, string[]>();
  for (const img of images.results as { model_id: string; filename: string }[]) {
    const list = imagesByModel.get(img.model_id);
    if (list) list.push(img.filename);
    else imagesByModel.set(img.model_id, [img.filename]);
  }
  const myRatingByModel = new Map((myRatings.results as Rating[]).map((r) => [r.model_id, r.score]));
  const statsByModel = new Map(
    (stats.results as { model_id: string; count: number; avg: number }[]).map((s) => [s.model_id, s])
  );

  return c.json({
    models: (models.results as Model[]).map((m) => ({
      ...m,
      images: imagesByModel.get(m.id) ?? [],
      myRating: myRatingByModel.get(m.id) ?? null,
      ratingCount: statsByModel.get(m.id)?.count,
      avgScore: statsByModel.get(m.id)?.avg,
    })),
  });
});

app.post("/models", async (c) => {
  await requireAdmin(c);
  const body = await c.req.json<Record<string, unknown>>();
  const name = text(body.name) ?? fail(400, "שם דגם הוא שדה חובה");
  const sku = text(body.sku);
  const db = c.env.DB;

  if (sku && (await db.prepare(`SELECT 1 FROM models WHERE sku = ?`).bind(sku).first())) {
    fail(400, `מק"ט ${sku} כבר קיים`);
  }

  const model = await db
    .prepare(
      `INSERT INTO models (id, sku, name, brand, category, notes) VALUES (?, ?, ?, ?, ?, ?) RETURNING *`
    )
    .bind(crypto.randomUUID(), sku, name, text(body.brand), text(body.category), text(body.notes))
    .first<Model>();
  return c.json({ model });
});

// The browser parses the CSV/Excel file and sends rows in chunks, because
// spreadsheet parsing does not fit in the Workers Free CPU limit (10ms).
app.post("/models/import", async (c) => {
  await requireAdmin(c);
  const body = await c.req.json<{ rows?: unknown }>();
  if (!Array.isArray(body.rows) || body.rows.length > MAX_IMPORT_ROWS) fail(400, "נתוני ייבוא לא תקינים");

  const rows = (body.rows as Record<string, unknown>[])
    .map((r) => ({
      name: text(r?.name),
      sku: text(r?.sku),
      brand: text(r?.brand),
      category: text(r?.category),
      notes: text(r?.notes),
    }))
    .filter((r): r is typeof r & { name: string } => r.name !== null);

  const db = c.env.DB;
  const [bySku, byName] = await db.batch<{ id: string; key: string }>([
    db
      .prepare(`SELECT id, sku AS key FROM models WHERE sku IN (SELECT value FROM json_each(?))`)
      .bind(JSON.stringify(rows.filter((r) => r.sku).map((r) => r.sku))),
    db
      .prepare(
        `SELECT id, name AS key FROM models
         WHERE (sku IS NULL OR sku = '') AND name IN (SELECT value FROM json_each(?))`
      )
      .bind(JSON.stringify(rows.filter((r) => !r.sku).map((r) => r.name))),
  ]);
  const idBySku = new Map(bySku.results.map((r) => [r.key, r.id]));
  const idByName = new Map(byName.results.map((r) => [r.key, r.id]));

  let created = 0;
  let updated = 0;
  const statements = rows.map((r) => {
    const ids = r.sku ? idBySku : idByName;
    const key = r.sku ?? r.name;
    const existing = ids.get(key);
    if (existing) {
      updated++;
      return db
        .prepare(`UPDATE models SET name = ?, brand = ?, category = ?, notes = ? WHERE id = ?`)
        .bind(r.name, r.brand, r.category, r.notes, existing);
    }
    created++;
    const id = crypto.randomUUID();
    ids.set(key, id);
    return db
      .prepare(`INSERT INTO models (id, sku, name, brand, category, notes) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(id, r.sku, r.name, r.brand, r.category, r.notes);
  });
  if (statements.length) await db.batch(statements);

  return c.json({ created, updated, total: rows.length });
});

app.patch("/models/:id", async (c) => {
  await requireAdmin(c);
  const id = c.req.param("id");
  const body = await c.req.json<Record<string, unknown>>();
  const existing =
    (await c.env.DB.prepare(`SELECT * FROM models WHERE id = ?`).bind(id).first<Model>()) ??
    fail(404, "דגם לא נמצא");
  const field = (key: "sku" | "brand" | "category" | "notes") =>
    body[key] !== undefined ? text(body[key]) : existing[key];

  const model = await c.env.DB.prepare(
    `UPDATE models SET name = ?, sku = ?, brand = ?, category = ?, notes = ?, active = ? WHERE id = ? RETURNING *`
  )
    .bind(
      text(body.name) ?? existing.name,
      field("sku"),
      field("brand"),
      field("category"),
      field("notes"),
      body.active !== undefined ? (body.active ? 1 : 0) : existing.active,
      id
    )
    .first<Model>();
  return c.json({ model });
});

app.delete("/models/:id", async (c) => {
  await requireAdmin(c);
  const id = c.req.param("id");
  const { results } = await c.env.DB.prepare(`SELECT filename FROM images WHERE model_id = ?`)
    .bind(id)
    .all<{ filename: string }>();
  await c.env.DB.prepare(`DELETE FROM models WHERE id = ?`).bind(id).run();
  if (results.length) await c.env.IMAGES.delete(results.map((r) => r.filename));
  return c.json({ ok: true });
});

// ─── Images ──────────────────────────────────────────────────────────────

app.get("/images", async (c) => {
  await requireAdmin(c);
  const where = c.req.query("unassigned") === "1" ? "WHERE model_id IS NULL" : "";
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM images ${where} ORDER BY created_at DESC, rowid DESC`
  ).all<ModelImage>();
  return c.json({ images: results });
});

// One image per request, streamed straight to R2. The client generates the id,
// so retrying a request that timed out can't create a duplicate.
app.put("/images/:id", async (c) => {
  await requireAdmin(c);
  const id = c.req.param("id");
  const originalName = c.req.query("name") || "";
  const ext = fileExtension(originalName);
  const size = Number(c.req.header("content-length"));

  if (!UUID.test(id)) fail(400, "מזהה תמונה לא תקין");
  if (!IMAGE_MIME[ext]) fail(400, "סוג קובץ לא נתמך");
  if (!c.req.raw.body || !(size > 0)) fail(400, "קובץ ריק");
  if (size > MAX_IMAGE_SIZE) fail(413, "התמונה גדולה מדי (עד 15MB)");

  const filename = `${id}.${ext}`;
  await c.env.IMAGES.put(filename, c.req.raw.body, { httpMetadata: { contentType: IMAGE_MIME[ext] } });
  await c.env.DB.prepare(
    `INSERT INTO images (id, model_id, original_name, filename)
     VALUES (?1, (SELECT id FROM models WHERE id = ?2), ?3, ?4)
     ON CONFLICT(id) DO NOTHING`
  )
    .bind(id, c.req.query("modelId") || null, originalName, filename)
    .run();
  return c.json({ ok: true });
});

app.patch("/images/:id", async (c) => {
  await requireAdmin(c);
  const body = await c.req.json<{ modelId?: unknown }>();
  const image = await c.env.DB.prepare(`UPDATE images SET model_id = ? WHERE id = ? RETURNING *`)
    .bind(text(body.modelId), c.req.param("id"))
    .first<ModelImage>();
  return c.json({ image });
});

app.delete("/images/:id", async (c) => {
  await requireAdmin(c);
  const image = await c.env.DB.prepare(`DELETE FROM images WHERE id = ? RETURNING filename`)
    .bind(c.req.param("id"))
    .first<{ filename: string }>();
  if (image) await c.env.IMAGES.delete(image.filename);
  return c.json({ ok: true });
});

app.get("/files/:filename", async (c) => {
  await requireUser(c);
  const object = (await c.env.IMAGES.get(c.req.param("filename"))) ?? fail(404, "קובץ לא נמצא");
  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      ETag: object.httpEtag,
    },
  });
});

// ─── Ratings ─────────────────────────────────────────────────────────────

app.get("/ratings", async (c) => {
  const user = await requireUser(c);
  const db = c.env.DB;
  const [ratings, total] = await db.batch([
    db
      .prepare(
        `SELECT r.score, r.updated_at,
                m.id AS modelId, m.name AS modelName, m.sku AS modelSku,
                m.brand AS modelBrand, m.category AS modelCategory,
                (SELECT filename FROM images WHERE model_id = m.id ORDER BY sort_order, rowid LIMIT 1) AS image
         FROM ratings r JOIN models m ON m.id = r.model_id
         WHERE r.user_id = ?
         ORDER BY r.updated_at DESC`
      )
      .bind(user.id),
    db.prepare(`SELECT COUNT(*) AS c FROM models WHERE active = 1`),
  ]);

  const rows = ratings.results as { score: number }[];
  const byScore: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const r of rows) byScore[r.score]++;

  return c.json({
    ratings: rows,
    totals: { rated: rows.length, totalModels: (total.results[0] as { c: number }).c, byScore },
  });
});

app.post("/ratings", async (c) => {
  const user = await requireUser(c);
  const body = await c.req.json<{ modelId?: unknown; score?: unknown }>();
  const modelId = text(body.modelId) ?? fail(400, "חובה לציין דגם");
  const score = Number(body.score);
  if (!Number.isInteger(score) || score < 1 || score > 4) fail(400, "ציון חייב להיות בין 1 ל-4");

  const db = c.env.DB;
  if (!(await db.prepare(`SELECT 1 FROM models WHERE id = ?`).bind(modelId).first())) {
    fail(404, "דגם לא נמצא");
  }
  await db.batch([
    db
      .prepare(
        `INSERT INTO ratings (id, user_id, model_id, score) VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, model_id) DO UPDATE SET score = excluded.score, updated_at = datetime('now')`
      )
      .bind(crypto.randomUUID(), user.id, modelId, score),
    db
      .prepare(`UPDATE users SET last_model_id = ?, last_seen_at = datetime('now') WHERE id = ?`)
      .bind(modelId, user.id),
  ]);
  return c.json({ ok: true });
});

app.delete("/ratings", async (c) => {
  const user = await requireUser(c);
  const body = await c.req.json<{ modelId?: unknown }>();
  const modelId = text(body.modelId) ?? fail(400, "חובה לציין דגם");
  await c.env.DB.prepare(`DELETE FROM ratings WHERE user_id = ? AND model_id = ?`)
    .bind(user.id, modelId)
    .run();
  return c.json({ ok: true });
});

// ─── Admin summary & export ──────────────────────────────────────────────

app.get("/summary", async (c) => {
  await requireAdmin(c);
  const db = c.env.DB;
  const [perModel, perUser, rawRatings, totals] = await db.batch([
    db.prepare(
      `SELECT m.id, m.name, m.sku, m.brand, m.category,
              COUNT(r.id) AS ratingCount, AVG(r.score) AS avgScore
       FROM models m LEFT JOIN ratings r ON r.model_id = m.id
       WHERE m.active = 1
       GROUP BY m.id ORDER BY avgScore DESC`
    ),
    db.prepare(
      `SELECT u.id, u.name, u.is_anonymous, u.role,
              COUNT(r.id) AS ratingCount, AVG(r.score) AS avgScore
       FROM users u LEFT JOIN ratings r ON r.user_id = u.id
       GROUP BY u.id
       HAVING ratingCount > 0 OR u.is_anonymous = 0
       ORDER BY ratingCount DESC`
    ),
    db.prepare(
      `SELECT r.id, r.score, r.updated_at, r.created_at,
              u.id AS userId, u.name AS userName, u.is_anonymous AS isAnonymous,
              m.id AS modelId, m.name AS modelName, m.sku AS modelSku
       FROM ratings r
       JOIN users u ON u.id = r.user_id
       JOIN models m ON m.id = r.model_id
       ORDER BY r.updated_at DESC`
    ),
    db.prepare(
      `SELECT (SELECT COUNT(*) FROM models WHERE active = 1) AS models,
              (SELECT COUNT(*) FROM users WHERE is_anonymous = 0 AND role = 'rater') AS raters,
              (SELECT COUNT(*) FROM ratings) AS ratings`
    ),
  ]);
  return c.json({
    perModel: perModel.results,
    perUser: perUser.results,
    rawRatings: rawRatings.results,
    totals: totals.results[0],
  });
});

function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

app.get("/export", async (c) => {
  await requireAdmin(c);
  const { results } = await c.env.DB.prepare(
    `SELECT u.name AS rater, u.is_anonymous AS anonymous, m.sku, m.name AS model,
            r.score, r.created_at, r.updated_at
     FROM ratings r
     JOIN users u ON u.id = r.user_id
     JOIN models m ON m.id = r.model_id
     ORDER BY m.name, u.name`
  ).all<Record<string, unknown>>();

  const lines = [
    ["מדרג", "אנונימי", 'מק"ט', "דגם", "ציון", "נוצר", "עודכן"],
    ...results.map((r) => [
      r.rater,
      r.anonymous ? "כן" : "לא",
      r.sku,
      r.model,
      r.score,
      r.created_at,
      r.updated_at,
    ]),
  ].map((row) => row.map(csvEscape).join(","));

  return new Response("\uFEFF" + lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="rateit-export.csv"`,
    },
  });
});

export default app;

const { createClient } = require("@libsql/client");
const { createClient: createSupabaseClient } = require("@supabase/supabase-js");
const {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} = require("node:crypto");
const fsSync = require("node:fs");
const fs = require("node:fs/promises");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const MAX_JSON_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const SESSION_TTL_SECONDS = 4 * 60 * 60;
const DEVELOPMENT_SESSION_SECRET = randomUUID() + randomUUID();
const loginAttempts = new Map();
let database;
let supabase;
let schemaReady;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url && !serviceKey) {
    if (process.env.VERCEL) {
      throw new HttpError(503, "Configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for this deployment.");
    }
    return null;
  }
  if (!url || !serviceKey) {
    throw new HttpError(503, "Configure both SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  }

  if (!supabase) {
    supabase = createSupabaseClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return supabase;
}

function getStorageBucket() {
  return process.env.SUPABASE_STORAGE_BUCKET || "nirmal-kutiya-assets";
}

function getDatabase() {
  if (!database) {
    const url = process.env.TURSO_DATABASE_URL;
    if (process.env.VERCEL && !url) {
      throw new HttpError(503, "Configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for this deployment.");
    }

    const localUrl = url || `file:${path.join(ROOT, "data", "nirmal-kutiya.db").replace(/\\/g, "/")}`;
    if (localUrl.startsWith("file:")) {
      const localPath = path.resolve(ROOT, localUrl.slice("file:".length));
      fsSync.mkdirSync(path.dirname(localPath), { recursive: true });
    }
    database = createClient({
      url: localUrl,
      authToken: process.env.TURSO_AUTH_TOKEN || undefined,
    });
  }
  return database;
}

async function ensureSchema() {
  if (getSupabase()) return;
  if (!schemaReady) {
    const db = getDatabase();
    schemaReady = db.batch([
      `CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title_en TEXT NOT NULL,
        title_pa TEXT NOT NULL,
        description_en TEXT NOT NULL DEFAULT '',
        description_pa TEXT NOT NULL DEFAULT '',
        start_at TEXT NOT NULL,
        end_at TEXT NOT NULL,
        poster_url TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS events_end_at_idx ON events (end_at)",
      "CREATE INDEX IF NOT EXISTS events_start_at_idx ON events (start_at)",
      `CREATE TABLE IF NOT EXISTS photos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title_en TEXT NOT NULL,
        title_pa TEXT NOT NULL,
        alt_en TEXT NOT NULL,
        alt_pa TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'community',
        image_url TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
    ], "write");
  }
  await schemaReady;
}

function sendJson(res, status, value, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  Object.entries(headers).forEach(([name, value]) => res.setHeader(name, value));
  res.end(JSON.stringify(value));
}

async function readJson(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }

  if (typeof req.body === "string") {
    if (Buffer.byteLength(req.body) > MAX_JSON_BYTES) throw new HttpError(413, "Request is too large.");
    try {
      return JSON.parse(req.body);
    } catch {
      throw new HttpError(400, "Invalid JSON request.");
    }
  }

  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > MAX_JSON_BYTES) throw new HttpError(413, "Request is too large.");
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Invalid JSON request.");
  }
}

function getSessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    throw new HttpError(503, "Admin session signing is not configured.");
  }
  return DEVELOPMENT_SESSION_SECRET;
}

function makeSessionCookie(req) {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const signature = createHmac("sha256", getSessionSecret()).update(String(expiresAt)).digest("hex");
  const secure = process.env.VERCEL || req.headers["x-forwarded-proto"] === "https";
  return `nk_admin=${expiresAt}.${signature}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}${secure ? "; Secure" : ""}`;
}

function isAuthenticated(req) {
  const cookie = req.headers.cookie || "";
  const match = cookie.match(/(?:^|;\s*)nk_admin=(\d+)\.([a-f0-9]{64})(?:;|$)/);
  if (!match) return false;

  const expiresAt = Number(match[1]);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return false;

  try {
    const expected = createHmac("sha256", getSessionSecret()).update(match[1]).digest();
    const actual = Buffer.from(match[2], "hex");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function requireAdmin(req) {
  if (!isAuthenticated(req)) throw new HttpError(401, "Please sign in again to continue.");
}

function ensureSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;

  const host = req.headers["x-forwarded-host"] || req.headers.host;
  try {
    if (!host || new URL(origin).host !== host) throw new HttpError(403, "Request origin was rejected.");
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(403, "Request origin was rejected.");
  }
}

function getClientIp(req) {
  if (process.env.VERCEL) {
    return (req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "local";
}

function verifyAdminCode(input) {
  const configuredCode = process.env.ADMIN_CODE;
  if (!configuredCode) throw new HttpError(503, "Admin access is not configured.");
  const received = createHash("sha256").update(String(input || "")).digest();
  const expected = createHash("sha256").update(configuredCode).digest();
  return timingSafeEqual(received, expected);
}

function getImageData(dataUrl) {
  if (typeof dataUrl !== "string") throw new HttpError(400, "Choose an image to upload.");
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new HttpError(400, "Use a JPEG, PNG or WebP image.");

  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    throw new HttpError(413, "Images must be no larger than 5 MB.");
  }

  const signatures = {
    "image/jpeg": buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
    "image/png": buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    "image/webp": buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP",
  };
  if (!signatures[match[1]]) throw new HttpError(400, "Image content does not match its file type.");

  const extension = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[match[1]];
  return { buffer, contentType: match[1], extension };
}

async function storeImage(dataUrl) {
  const { buffer, contentType, extension } = getImageData(dataUrl);
  const filename = `${randomUUID()}.${extension}`;

  const remoteDatabase = getSupabase();
  if (remoteDatabase) {
    const bucket = remoteDatabase.storage.from(getStorageBucket());
    const objectPath = `uploads/${filename}`;
    const { error } = await bucket.upload(objectPath, buffer, {
      contentType,
      upsert: false,
    });
    if (error) throw error;
    return bucket.getPublicUrl(objectPath).data.publicUrl;
  }

  if (process.env.VERCEL) {
    throw new HttpError(503, "Configure Supabase Storage before uploading images.");
  }

  const uploadDirectory = path.join(ROOT, "assets", "uploads");
  await fs.mkdir(uploadDirectory, { recursive: true });
  await fs.writeFile(path.join(uploadDirectory, filename), buffer, { flag: "wx" });
  return `/assets/uploads/${filename}`;
}

async function removeImage(url) {
  if (!url) return;
  if (url.startsWith("/assets/uploads/")) {
    const filename = path.basename(url);
    if (filename === url.slice("/assets/uploads/".length)) {
      await fs.rm(path.join(ROOT, "assets", "uploads", filename), { force: true });
    }
    return;
  }

  const remoteDatabase = getSupabase();
  if (remoteDatabase) {
    const publicBase = new URL(process.env.SUPABASE_URL).origin;
    const imageUrl = new URL(url);
    const prefix = `/storage/v1/object/public/${getStorageBucket()}/`;
    if (imageUrl.origin === publicBase && imageUrl.pathname.startsWith(prefix)) {
      const objectPath = decodeURIComponent(imageUrl.pathname.slice(prefix.length));
      const { error } = await remoteDatabase.storage.from(getStorageBucket()).remove([objectPath]);
      if (error) throw error;
    }
    return;
  }

  if (process.env.VERCEL && url.startsWith("https://")) {
    if (!process.env.BLOB_READ_WRITE_TOKEN) return;
    const { del } = await import("@vercel/blob");
    await del(url);
  }
}

async function deleteExpiredEvents(db) {
  const now = new Date().toISOString();
  const remoteDatabase = getSupabase();
  if (remoteDatabase) {
    const { data: expired, error: selectError } = await remoteDatabase
      .from("events")
      .select("poster_url")
      .lte("end_at", now);
    if (selectError) throw selectError;
    if (!expired.length) return;

    const { error: deleteError } = await remoteDatabase
      .from("events")
      .delete()
      .lte("end_at", now);
    if (deleteError) throw deleteError;
    for (const row of expired) {
      try {
        await removeImage(row.poster_url);
      } catch (error) {
        console.error("Could not remove expired event poster:", error.message);
      }
    }
    return;
  }

  const localDatabase = db || getDatabase();
  const expired = await localDatabase.execute({
    sql: "SELECT poster_url FROM events WHERE end_at <= ?",
    args: [now],
  });
  if (expired.rows.length) {
    await localDatabase.execute({ sql: "DELETE FROM events WHERE end_at <= ?", args: [now] });
    for (const row of expired.rows) {
      try {
        await removeImage(row.poster_url);
      } catch (error) {
        console.error("Could not remove expired event poster:", error.message);
      }
    }
  }
}

async function listEvents() {
  const remoteDatabase = getSupabase();
  if (remoteDatabase) {
    await deleteExpiredEvents();
    const now = new Date().toISOString();
    const { data, error } = await remoteDatabase
      .from("events")
      .select("id, title_en, title_pa, description_en, description_pa, start_at, end_at, poster_url, created_at")
      .gt("end_at", now)
      .order("start_at", { ascending: true });
    if (error) throw error;

    return data.sort((first, second) => {
      const firstStatus = Date.parse(first.start_at) <= Date.parse(now) ? 0 : 1;
      const secondStatus = Date.parse(second.start_at) <= Date.parse(now) ? 0 : 1;
      return firstStatus - secondStatus || Date.parse(first.start_at) - Date.parse(second.start_at);
    });
  }

  const db = getDatabase();
  await ensureSchema();
  await deleteExpiredEvents(db);
  const now = new Date().toISOString();
  const result = await db.execute({
    sql: `SELECT id, title_en, title_pa, description_en, description_pa,
                 start_at, end_at, poster_url, created_at
          FROM events
          WHERE end_at > ?
          ORDER BY CASE WHEN start_at <= ? THEN 0 ELSE 1 END, start_at ASC`,
    args: [now, now],
  });
  return result.rows;
}

function normaliseDate(value, label) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) throw new HttpError(400, `Enter a valid ${label}.`);
  return date.toISOString();
}

function requireText(value, label, maxLength = 180) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new HttpError(400, `${label} is required and must be no longer than ${maxLength} characters.`);
  }
  return value.trim();
}

async function handleLogin(req, res) {
  ensureSameOrigin(req);
  const ip = getClientIp(req);
  const now = Date.now();
  const attempt = loginAttempts.get(ip);
  if (attempt && now - attempt.startedAt < 15 * 60 * 1000 && attempt.count >= 5) {
    throw new HttpError(429, "Too many attempts. Try again in 15 minutes.");
  }

  const body = await readJson(req);
  if (!verifyAdminCode(body.code)) {
    const current = loginAttempts.get(ip);
    if (!current || now - current.startedAt >= 15 * 60 * 1000) {
      loginAttempts.set(ip, { startedAt: now, count: 1 });
    } else {
      current.count += 1;
    }
    throw new HttpError(401, "That developer code is not correct.");
  }

  loginAttempts.delete(ip);
  sendJson(res, 200, { authenticated: true }, { "Set-Cookie": makeSessionCookie(req) });
}

async function handleAdminPhoto(req, res) {
  ensureSameOrigin(req);
  requireAdmin(req);
  const body = await readJson(req);
  if (!["darbar", "baba", "community", "samagam"].includes(body.category)) {
    throw new HttpError(400, "Choose a valid photo category.");
  }
  const record = {
    title_en: requireText(body.title_en, "English photo title"),
    title_pa: optionalText(body.title_pa, "Punjabi photo title", 180),
    alt_en: optionalText(body.alt_en, "English image description", 180),
    alt_pa: optionalText(body.alt_pa, "Punjabi image description", 180),
    category: body.category,
    created_at: new Date().toISOString(),
  };

  const imageUrl = await storeImage(body.image);
  record.image_url = imageUrl;
  try {
    const remoteDatabase = getSupabase();
    if (remoteDatabase) {
      const { data, error } = await remoteDatabase.from("photos").insert(record).select().single();
      if (error) throw error;
      sendJson(res, 201, { photo: data });
    } else {
      const db = getDatabase();
      await ensureSchema();
      const result = await db.execute({
        sql: `INSERT INTO photos (title_en, title_pa, alt_en, alt_pa, category, image_url, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [record.title_en, record.title_pa, record.alt_en, record.alt_pa, record.category, record.image_url, record.created_at],
      });
      sendJson(res, 201, { photo: { id: Number(result.lastInsertRowid), ...record } });
    }
  } catch (error) {
    try {
      await removeImage(imageUrl);
    } catch (cleanupError) {
      console.error("Could not remove an image after a failed photo insert:", cleanupError.message);
    }
    throw error;
  }
}

async function handleAdminEvent(req, res) {
  ensureSameOrigin(req);
  requireAdmin(req);
  const body = await readJson(req);
  const startAt = normaliseDate(body.start_at, "start date");
  const endAt = normaliseDate(body.end_at, "end date");
  if (Date.parse(endAt) <= Date.parse(startAt)) throw new HttpError(400, "The end date must be after the start date.");

  const record = {
    title_en: requireText(body.title_en, "English event title"),
    title_pa: optionalText(body.title_pa, "Punjabi event title", 180),
    description_en: optionalText(body.description_en, "English event details"),
    description_pa: optionalText(body.description_pa, "Punjabi event details"),
    start_at: startAt,
    end_at: endAt,
    created_at: new Date().toISOString(),
  };

  const posterUrl = body.poster ? await storeImage(body.poster) : "";
  record.poster_url = posterUrl;
  try {
    const remoteDatabase = getSupabase();
    if (remoteDatabase) {
      const { data, error } = await remoteDatabase.from("events").insert(record).select().single();
      if (error) throw error;
      sendJson(res, 201, { event: data });
    } else {
      const db = getDatabase();
      await ensureSchema();
      const result = await db.execute({
        sql: `INSERT INTO events
              (title_en, title_pa, description_en, description_pa, start_at, end_at, poster_url, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [record.title_en, record.title_pa, record.description_en, record.description_pa, record.start_at, record.end_at, record.poster_url, record.created_at],
      });
      sendJson(res, 201, { event: { id: Number(result.lastInsertRowid), ...record } });
    }
  } catch (error) {
    try {
      await removeImage(posterUrl);
    } catch (cleanupError) {
      console.error("Could not remove a poster after a failed event insert:", cleanupError.message);
    }
    throw error;
  }
}

function optionalText(value, label, maxLength = 2000) {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string" || value.length > maxLength) {
    throw new HttpError(400, `${label} must be no longer than ${maxLength} characters.`);
  }
  return value.trim();
}

async function handleDelete(req, res, collection, id) {
  ensureSameOrigin(req);
  requireAdmin(req);
  const table = collection === "photos" ? "photos" : "events";
  const imageColumn = collection === "photos" ? "image_url" : "poster_url";
  let imageUrl;
  const remoteDatabase = getSupabase();
  if (remoteDatabase) {
    const { data: found, error: selectError } = await remoteDatabase
      .from(table)
      .select(imageColumn)
      .eq("id", id)
      .maybeSingle();
    if (selectError) throw selectError;
    if (!found) throw new HttpError(404, "That item no longer exists.");
    imageUrl = found[imageColumn];

    const { error: deleteError } = await remoteDatabase.from(table).delete().eq("id", id);
    if (deleteError) throw deleteError;
  } else {
    const db = getDatabase();
    await ensureSchema();
    const found = await db.execute({
      sql: `SELECT ${imageColumn} AS image_url FROM ${table} WHERE id = ?`,
      args: [id],
    });
    if (!found.rows.length) throw new HttpError(404, "That item no longer exists.");
    imageUrl = found.rows[0].image_url;
    await db.execute({ sql: `DELETE FROM ${table} WHERE id = ?`, args: [id] });
  }

  try {
    await removeImage(imageUrl);
  } catch (error) {
    console.error("Could not remove an uploaded image:", error.message);
  }
  sendJson(res, 200, { deleted: true });
}

async function handleRequest(req, res) {
  const pathname = new URL(req.url, "http://localhost").pathname.replace(/\/+$/, "") || "/";
  const method = req.method || "GET";

  if (method === "GET" && pathname === "/api/health") {
    const remoteDatabase = getSupabase();
    if (remoteDatabase) {
      const { error } = await remoteDatabase.from("events").select("id").limit(1);
      if (error) throw error;
      return sendJson(res, 200, { ok: true, database: "supabase" });
    }
    await ensureSchema();
    return sendJson(res, 200, { ok: true, database: "sqlite" });
  }

  if (method === "GET" && pathname === "/api/cron/cleanup") {
    const secret = process.env.CRON_SECRET;
    if (!secret) throw new HttpError(503, "Scheduled cleanup is not configured.");
    if (req.headers.authorization !== `Bearer ${secret}`) throw new HttpError(401, "Not authorized.");
    const remoteDatabase = getSupabase();
    if (remoteDatabase) {
      await deleteExpiredEvents();
    } else {
      const db = getDatabase();
      await ensureSchema();
      await deleteExpiredEvents(db);
    }
    return sendJson(res, 200, { cleaned: true });
  }

  if (method === "GET" && (pathname === "/api/events" || pathname === "/api/events/active")) {
    const events = await listEvents();
    return sendJson(res, 200, pathname.endsWith("/active") ? { event: events[0] || null } : { events });
  }

  if (method === "GET" && pathname === "/api/photos") {
    const remoteDatabase = getSupabase();
    if (remoteDatabase) {
      const { data, error } = await remoteDatabase
        .from("photos")
        .select("id, title_en, title_pa, alt_en, alt_pa, category, image_url, created_at")
        .order("id", { ascending: false });
      if (error) throw error;
      return sendJson(res, 200, { photos: data });
    }
    const db = getDatabase();
    await ensureSchema();
    const result = await db.execute(
      `SELECT id, title_en, title_pa, alt_en, alt_pa, category, image_url, created_at
       FROM photos ORDER BY id DESC`,
    );
    return sendJson(res, 200, { photos: result.rows });
  }

  if (method === "POST" && pathname === "/api/auth/login") return handleLogin(req, res);
  if (method === "GET" && pathname === "/api/auth/session") {
    return sendJson(res, 200, { authenticated: isAuthenticated(req) });
  }
  if (method === "POST" && pathname === "/api/auth/logout") {
    ensureSameOrigin(req);
    return sendJson(res, 200, { authenticated: false }, {
      "Set-Cookie": "nk_admin=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0",
    });
  }
  if (method === "POST" && pathname === "/api/admin/photos") return handleAdminPhoto(req, res);
  if (method === "POST" && pathname === "/api/admin/events") return handleAdminEvent(req, res);

  const deleteMatch = pathname.match(/^\/api\/admin\/(photos|events)\/(\d+)$/);
  if (method === "DELETE" && deleteMatch) {
    return handleDelete(req, res, deleteMatch[1], Number(deleteMatch[2]));
  }

  throw new HttpError(404, "API route not found.");
}

async function apiHandler(req, res) {
  try {
    await handleRequest(req, res);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error("API request failed:", error.message);
    if (!res.headersSent) sendJson(res, status, {
      error: status === 500 ? "The request could not be completed." : error.message,
    });
    else res.end();
  }
}

module.exports = apiHandler;

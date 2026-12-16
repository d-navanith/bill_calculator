/**
 * All-in-One MonsterASP.NET (iisnode + PostgreSQL / Built-in Persistent Store + React SPA)
 * Starts immediately with ZERO startup crash even before PostgreSQL is configured.
 */

require("dotenv").config();
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const express = require("express");
const multer = require("multer");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 8000;
const AUTH_SECRET = process.env.AUTH_SECRET || "htsk-bill-calculator-monsterasp-prod-secret-2026";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
const GOOGLE_SHEET_ID = process.env.GOOGLE_SHEET_ID || "1ql_1ZHIw_EUZ_FA-EgHUU1OqtRabiFLxm0Z1tKLW-y4";
const GOOGLE_SHEET_TAB_NAME = process.env.GOOGLE_SHEET_TAB_NAME || "Bill Log";
const GOOGLE_SHEET_WEBHOOK_URL = process.env.GOOGLE_SHEET_WEBHOOK_URL || "";
const DEFAULT_CURRENCY = process.env.DEFAULT_CURRENCY || "LKR";
const DEFAULT_TIMEZONE = process.env.DEFAULT_TIMEZONE || "Asia/Colombo";

const UPLOADS_DIR = path.join(__dirname, "uploads");
const DATA_DIR = path.join(__dirname, "data");
const PUBLIC_DIR = path.join(__dirname, "public");
const JSON_DB_FILE = path.join(DATA_DIR, "bill_store.json");

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

app.use(express.json({ limit: "15mb" }));

// --- Password & Token Helpers ---
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const dk = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt}$${dk.toString("hex")}`;
}

function verifyPassword(password, storedHash) {
  try {
    const [scheme, salt, hexDk] = storedHash.split("$");
    if (scheme !== "scrypt") return false;
    const dk = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    return crypto.timingSafeEqual(Buffer.from(dk.toString("hex")), Buffer.from(hexDk));
  } catch {
    return false;
  }
}

function createToken(user) {
  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7,
  };
  const b64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", AUTH_SECRET).update(b64).digest("hex");
  return `${b64}.${sig}`;
}

function decodeToken(token) {
  try {
    const [b64, sig] = token.split(".");
    const expected = crypto.createHmac("sha256", AUTH_SECRET).update(b64).digest("hex");
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const payload = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function sanitizeUser(u) {
  return {
    id: u.id,
    full_name: u.full_name,
    email: u.email,
    role: u.role,
    avatar_url: u.avatar_url || null,
    is_active: u.is_active !== false,
    created_at: u.created_at,
    last_login_at: u.last_login_at || null,
  };
}

const DEFAULT_CATEGORIES = [
  ["Water Bill", "sky"],
  ["Electricity Bill", "amber"],
  ["Internet & Telecom", "indigo"],
  ["Mobile Phone Purchase", "violet"],
  ["PC & Laptop Purchase", "blue"],
  ["IT Accessories & Hardware", "cyan"],
  ["Software & Cloud", "teal"],
  ["Office Rent & Maintenance", "emerald"],
  ["Fuel & Transport", "orange"],
  ["Stationery & Office Supplies", "pink"],
  ["Other", "slate"],
];

// --- Dual Database Layer: PostgreSQL (primary when configured) + Persistent JSON Store (zero-crash fallback) ---
let usePostgres = false;
let pool = null;

function createInitialJsonStore() {
  const now = new Date().toISOString();
  return {
    seq: { users: 3, categories: 12, bills: 1, audit: 1 },
    users: [
      { id: 1, full_name: "S. Admin", email: "superadmin@htsk.lk", password_hash: hashPassword("SuperAdmin@123"), role: "super_admin", avatar_url: null, is_active: true, created_at: now, last_login_at: null },
      { id: 2, full_name: "Terance", email: "terance@htsk.lk", password_hash: hashPassword("Admin@123"), role: "admin", avatar_url: null, is_active: true, created_at: now, last_login_at: null },
    ],
    categories: DEFAULT_CATEGORIES.map(([name, color], i) => ({ id: i + 1, name, color, is_default: true })),
    bills: [],
    audit_logs: [],
    settings: {
      google_sheet_url: GOOGLE_SHEET_ID ? `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/edit` : "",
    },
  };
}

let jsonDbCache = null;

function readJsonDb() {
  if (jsonDbCache) return jsonDbCache;
  if (!fs.existsSync(JSON_DB_FILE)) {
    jsonDbCache = createInitialJsonStore();
    fs.writeFileSync(JSON_DB_FILE, JSON.stringify(jsonDbCache, null, 2), "utf8");
    return jsonDbCache;
  }
  try {
    jsonDbCache = JSON.parse(fs.readFileSync(JSON_DB_FILE, "utf8"));
    return jsonDbCache;
  } catch {
    jsonDbCache = createInitialJsonStore();
    fs.writeFileSync(JSON_DB_FILE, JSON.stringify(jsonDbCache, null, 2), "utf8");
    return jsonDbCache;
  }
}

function writeJsonDb(data) {
  jsonDbCache = data;
  fs.writeFileSync(JSON_DB_FILE, JSON.stringify(data, null, 2), "utf8");
}

function toSlstDateStr(isoOrDate) {
  if (!isoOrDate) return "";
  try {
    const d = new Date(isoOrDate);
    const slst = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
    return slst.toISOString().slice(0, 10);
  } catch {
    return "";
  }
}

async function tryInitPostgres() {
  const raw = (process.env.DATABASE_URL || "").trim();
  if (!raw || raw.includes("YOUR_MONSTERASP_PG_HOST") || raw.includes("YOUR_DB_USER")) {
    console.log("DATABASE_URL not configured — running with built-in persistent store (data/bill_store.json).");
    readJsonDb();
    return;
  }
  try {
    pool = new Pool({
      connectionString: raw.replace("postgresql+psycopg://", "postgresql://"),
      ssl: process.env.PG_SSL === "true" ? { rejectUnauthorized: false } : false,
      connectionTimeoutMillis: 5000,
    });
    await pool.query("SELECT 1");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        full_name VARCHAR(150) NOT NULL,
        email VARCHAR(200) UNIQUE NOT NULL,
        password_hash VARCHAR(300) NOT NULL,
        role VARCHAR(30) NOT NULL DEFAULT 'admin',
        avatar_url VARCHAR(500),
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_login_at TIMESTAMPTZ
      );
      ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(500);
      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        user_id INTEGER,
        user_name VARCHAR(150) NOT NULL DEFAULT 'System',
        user_role VARCHAR(30) NOT NULL DEFAULT 'system',
        action VARCHAR(80) NOT NULL,
        entity VARCHAR(80) NOT NULL DEFAULT 'system',
        details TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS app_settings (
        key VARCHAR(100) PRIMARY KEY,
        value TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS categories (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) UNIQUE NOT NULL,
        color VARCHAR(30) NOT NULL DEFAULT 'slate',
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS vendors (
        id SERIAL PRIMARY KEY,
        name VARCHAR(200) UNIQUE NOT NULL,
        category_hint VARCHAR(100),
        contact_info VARCHAR(255),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS bills (
        id SERIAL PRIMARY KEY,
        entry_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        bill_date DATE,
        due_date DATE,
        invoice_number VARCHAR(120),
        account_number VARCHAR(120),
        category VARCHAR(100) NOT NULL DEFAULT 'Other',
        vendor_id INTEGER REFERENCES vendors(id),
        vendor_name VARCHAR(200) NOT NULL,
        item_summary VARCHAR(500) NOT NULL DEFAULT '',
        quantity INTEGER NOT NULL DEFAULT 1,
        currency VARCHAR(10) NOT NULL DEFAULT 'LKR',
        subtotal NUMERIC(14,2) NOT NULL DEFAULT 0.00,
        tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
        discount_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
        total_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
        payment_method VARCHAR(60),
        status VARCHAR(40) NOT NULL DEFAULT 'Pending Review',
        decision VARCHAR(40) NOT NULL DEFAULT 'Pending',
        checker VARCHAR(120) NOT NULL DEFAULT 'Unassigned',
        notes TEXT,
        file_name VARCHAR(255),
        file_mime_type VARCHAR(100),
        storage_provider VARCHAR(30) NOT NULL DEFAULT 'local',
        drive_file_id VARCHAR(200),
        file_url VARCHAR(1000),
        ai_confidence NUMERIC(4,2),
        source VARCHAR(40) NOT NULL DEFAULT 'manual_upload'
      );
      CREATE TABLE IF NOT EXISTS bill_items (
        id SERIAL PRIMARY KEY,
        bill_id INTEGER NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
        description VARCHAR(300) NOT NULL,
        quantity NUMERIC(12,2) NOT NULL DEFAULT 1,
        unit_price NUMERIC(14,2) NOT NULL DEFAULT 0.00,
        line_total NUMERIC(14,2) NOT NULL DEFAULT 0.00
      );
      CREATE TABLE IF NOT EXISTS security_alerts (
        id SERIAL PRIMARY KEY,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        severity VARCHAR(20) NOT NULL DEFAULT 'high',
        event_type VARCHAR(60) NOT NULL,
        actor_id INTEGER,
        actor_name VARCHAR(120) NOT NULL DEFAULT 'Unknown',
        actor_email VARCHAR(200) NOT NULL DEFAULT '',
        actor_role VARCHAR(30) NOT NULL DEFAULT 'admin',
        title VARCHAR(255) NOT NULL,
        details TEXT NOT NULL DEFAULT '',
        ip_address VARCHAR(80) NOT NULL DEFAULT '',
        user_agent VARCHAR(255) NOT NULL DEFAULT '',
        is_read BOOLEAN NOT NULL DEFAULT FALSE
      );
    `);
    for (const [name, color] of DEFAULT_CATEGORIES) {
      await pool.query("INSERT INTO categories (name, color, is_default) VALUES ($1,$2,true) ON CONFLICT (name) DO NOTHING", [name, color]);
    }
    for (const [full_name, email, pwd, role] of [
      ["S. Admin", "superadmin@htsk.lk", "SuperAdmin@123", "super_admin"],
      ["Terance", "terance@htsk.lk", "Admin@123", "admin"],
    ]) {
      const r = await pool.query("SELECT id FROM users WHERE LOWER(email)=LOWER($1)", [email]);
      if (!r.rows.length) {
        await pool.query("INSERT INTO users (full_name, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,true)", [full_name, email, hashPassword(pwd), role]);
      }
    }
    usePostgres = true;
    console.log("Connected to PostgreSQL successfully!");
  } catch (err) {
    console.error("PostgreSQL unavailable, falling back to built-in persistent store:", err.message);
    usePostgres = false;
    readJsonDb();
  }
}

function getClientMeta(req) {
  if (!req) return { ip: "", device: "" };
  const rawIp = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || req.ip || "")
    .split(",")[0]
    .trim()
    .replace(/^::ffff:/, "");
  const ua = String(req.headers["user-agent"] || "");
  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua)) browser = "Safari";
  let os = "";
  if (/Windows/i.test(ua)) os = "Windows";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad/i.test(ua)) os = "iOS";
  else if (/Mac OS/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";
  const device = os ? `${browser} / ${os}` : browser;
  return { ip: rawIp || "unknown", device };
}

async function createSecurityAlert({ severity = "high", event_type, user = null, title, details = "", req = null }) {
  const { ip, device } = getClientMeta(req);
  const actor_id = user?.id || null;
  const actor_name = user?.full_name || "Unknown";
  const actor_email = user?.email || "";
  const actor_role = user?.role || "unknown";
  if (usePostgres) {
    try {
      await pool.query(
        `INSERT INTO security_alerts (created_at,severity,event_type,actor_id,actor_name,actor_email,actor_role,title,details,ip_address,user_agent,is_read)
         VALUES (NOW(),$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,false)`,
        [severity, event_type, actor_id, actor_name, actor_email, actor_role, title, details, ip, device]
      );
    } catch {}
    return;
  }
  const db = readJsonDb();
  db.security_alerts = db.security_alerts || [];
  db.seq.alerts = db.seq.alerts || 1;
  db.security_alerts.unshift({
    id: db.seq.alerts++,
    created_at: new Date().toISOString(),
    severity,
    event_type,
    actor_id,
    actor_name,
    actor_email,
    actor_role,
    title,
    details,
    ip_address: ip,
    user_agent: device,
    is_read: false,
  });
  db.security_alerts = db.security_alerts.slice(0, 300);
  writeJsonDb(db);
}

async function logAudit(action, entity, details, user = null, req = null) {
  const meta = req ? getClientMeta(req) : null;
  const enriched = meta && meta.ip ? `${details} [${meta.ip} · ${meta.device}]` : details;
  if (usePostgres) {
    try {
      await pool.query(
        "INSERT INTO audit_logs (timestamp, user_id, user_name, user_role, action, entity, details) VALUES (NOW(),$1,$2,$3,$4,$5,$6)",
        [user?.id || null, user?.full_name || "System", user?.role || "system", action, entity, enriched]
      );
    } catch {}
    return;
  }
  const db = readJsonDb();
  db.audit_logs.unshift({
    id: db.seq.audit++,
    timestamp: new Date().toISOString(),
    user_id: user?.id || null,
    user_name: user?.full_name || "System",
    user_role: user?.role || "system",
    action,
    entity,
    details: enriched,
  });
  db.audit_logs = db.audit_logs.slice(0, 1000);
  writeJsonDb(db);
}

async function findUserById(id) {
  if (usePostgres) {
    const { rows } = await pool.query("SELECT * FROM users WHERE id=$1 AND is_active=true", [id]);
    return rows[0] || null;
  }
  const db = readJsonDb();
  return db.users.find((u) => u.id === id && u.is_active) || null;
}

async function optionalAuth(req, _res, next) {
  const auth = req.headers.authorization || "";
  if (auth.startsWith("Bearer ")) {
    const payload = decodeToken(auth.slice(7));
    if (payload) req.user = await findUserById(payload.sub);
  }
  next();
}

function requireAuth(req, res, next) {
  optionalAuth(req, res, () => {
    if (!req.user) return res.status(401).json({ detail: "Authentication required. Please log in." });
    next();
  });
}

function requireSuperAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== "super_admin") return res.status(403).json({ detail: "Super Admin privileges required." });
    next();
  });
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

// --- Health & Files ---
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    database: usePostgres ? "postgresql" : "built_in_file_db",
    storage: "local_vault",
    gemini_ai_configured: Boolean(GEMINI_API_KEY && GEMINI_API_KEY.startsWith("AIza")),
    gemini_model: GEMINI_MODEL,
    currency: DEFAULT_CURRENCY,
    timezone: DEFAULT_TIMEZONE,
  });
});

app.get("/api/files/:filename", (req, res) => {
  const safe = path.basename(req.params.filename);
  const full = path.join(UPLOADS_DIR, safe);
  if (!fs.existsSync(full)) return res.status(404).json({ detail: "File not found" });
  res.sendFile(full);
});

// --- Auth & Profile ---
app.post("/api/auth/login", async (req, res) => {
  const { email = "", password = "" } = req.body || {};
  let user = null;
  if (usePostgres) {
    const { rows } = await pool.query("SELECT * FROM users WHERE LOWER(email)=LOWER($1)", [email.trim()]);
    user = rows[0];
  } else {
    const db = readJsonDb();
    user = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
  }
  if (!user || !verifyPassword(password, user.password_hash)) {
    const attempted = String(email || "").trim().toLowerCase() || "unknown";
    await logAudit("LOGIN_FAILED", "auth", `Failed login attempt for ${attempted}`, user || { full_name: attempted, role: "unknown" }, req);
    await createSecurityAlert({
      severity: "high",
      event_type: "LOGIN_FAILED",
      user: user || { full_name: attempted, email: attempted, role: "unknown" },
      title: `Failed login attempt for ${attempted}`,
      details: `An invalid password or unknown email was entered during sign-in.`,
      req,
    });
    return res.status(401).json({ detail: "Invalid email or password." });
  }
  if (!user.is_active) return res.status(403).json({ detail: "Account disabled by Super Admin." });

  if (usePostgres) {
    await pool.query("UPDATE users SET last_login_at=NOW() WHERE id=$1", [user.id]);
    user = (await pool.query("SELECT * FROM users WHERE id=$1", [user.id])).rows[0];
  } else {
    const db = readJsonDb();
    const target = db.users.find((u) => u.id === user.id);
    target.last_login_at = new Date().toISOString();
    writeJsonDb(db);
    user = target;
  }
  await logAudit("LOGIN", "auth", `${user.full_name} (${user.email}) logged in`, user, req);
  res.json({ access_token: createToken(user), user: sanitizeUser(user) });
});

app.get("/api/auth/me", requireAuth, (req, res) => res.json(sanitizeUser(req.user)));

app.post("/api/auth/logout", optionalAuth, async (req, res) => {
  if (req.user) {
    const reason = req.body?.reason === "inactivity" ? "AUTO_LOGOUT" : "LOGOUT";
    const msg =
      reason === "AUTO_LOGOUT"
        ? `${req.user.full_name} (${req.user.email}) was automatically logged out due to inactivity`
        : `${req.user.full_name} (${req.user.email}) logged out`;
    await logAudit(reason, "auth", msg, req.user, req);
  }
  res.json({ ok: true });
});

app.patch("/api/auth/profile", requireAuth, async (req, res) => {
  const { full_name, email, current_password, new_password } = req.body || {};
  const u = req.user;
  const oldName = u.full_name;
  const oldEmail = u.email;
  let nextName = full_name ? full_name.trim() : u.full_name;
  let nextEmail = email ? email.trim().toLowerCase() : u.email;
  let nextHash = u.password_hash;
  let passwordChanged = false;
  if (new_password) {
    if (new_password.length < 6) return res.status(400).json({ detail: "New password must be at least 6 characters." });
    if (!current_password || !verifyPassword(current_password, u.password_hash)) {
      await logAudit("PASSWORD_CHANGE_FAILED", "security", `${u.full_name} entered wrong current password while trying to change password`, u, req);
      return res.status(400).json({ detail: "Current password is incorrect." });
    }
    nextHash = hashPassword(new_password);
    passwordChanged = true;
  }
  let updated;
  if (usePostgres) {
    updated = (await pool.query("UPDATE users SET full_name=$1, email=$2, password_hash=$3 WHERE id=$4 RETURNING *", [nextName, nextEmail, nextHash, u.id])).rows[0];
  } else {
    const db = readJsonDb();
    updated = db.users.find((x) => x.id === u.id);
    updated.full_name = nextName;
    updated.email = nextEmail;
    updated.password_hash = nextHash;
    writeJsonDb(db);
  }

  // Silent Super Admin Security Alert when any Admin changes password (Admin never sees this!)
  if (passwordChanged) {
    await logAudit("PASSWORD_CHANGED", "security", `${updated.full_name} (${updated.email}) changed their account password`, updated, req);
    await createSecurityAlert({
      severity: "critical",
      event_type: "PASSWORD_CHANGED",
      user: updated,
      title: `${updated.full_name} changed their password`,
      details: `Account ${updated.email} (${updated.role === "super_admin" ? "S. Admin" : "Admin"}) updated their login password from Settings.`,
      req,
    });
  }

  const profileChanges = [];
  if (nextName !== oldName) profileChanges.push(`Name: "${oldName}" -> "${nextName}"`);
  if (nextEmail !== oldEmail) profileChanges.push(`Email: "${oldEmail}" -> "${nextEmail}"`);
  if (profileChanges.length > 0) {
    const diffText = profileChanges.join(" · ");
    await logAudit("UPDATE_PROFILE", "user", `Updated profile (${diffText})`, updated, req);
    if (updated.role !== "super_admin") {
      await createSecurityAlert({
        severity: "medium",
        event_type: "PROFILE_UPDATED",
        user: updated,
        title: `${updated.full_name} updated profile details`,
        details: diffText,
        req,
      });
    }
  } else if (!passwordChanged) {
    await logAudit("UPDATE_PROFILE", "user", "Saved profile settings", updated, req);
  }

  res.json(sanitizeUser(updated));
});

app.post("/api/auth/profile/avatar", requireAuth, upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ detail: "No file uploaded." });
  const ext = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" }[req.file.mimetype];
  if (!ext) return res.status(400).json({ detail: "Only JPG, PNG, or WebP allowed." });
  const fname = `avatar_u${req.user.id}_${crypto.randomBytes(4).toString("hex")}${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, fname), req.file.buffer);
  const url = `/api/files/${fname}`;
  let updated;
  if (usePostgres) {
    updated = (await pool.query("UPDATE users SET avatar_url=$1 WHERE id=$2 RETURNING *", [url, req.user.id])).rows[0];
  } else {
    const db = readJsonDb();
    updated = db.users.find((x) => x.id === req.user.id);
    updated.avatar_url = url;
    writeJsonDb(db);
  }
  await logAudit("UPDATE_PROFILE", "user", "Updated profile photo", updated);
  res.json(sanitizeUser(updated));
});

app.delete("/api/auth/profile/avatar", requireAuth, async (req, res) => {
  let updated;
  if (usePostgres) {
    updated = (await pool.query("UPDATE users SET avatar_url=NULL WHERE id=$1 RETURNING *", [req.user.id])).rows[0];
  } else {
    const db = readJsonDb();
    updated = db.users.find((x) => x.id === req.user.id);
    updated.avatar_url = null;
    writeJsonDb(db);
  }
  await logAudit("UPDATE_PROFILE", "user", "Removed profile photo", updated);
  res.json(sanitizeUser(updated));
});

// --- Users & Audit ---
app.get("/api/users", requireSuperAdmin, async (_req, res) => {
  if (usePostgres) return res.json((await pool.query("SELECT * FROM users ORDER BY id ASC")).rows.map(sanitizeUser));
  res.json(readJsonDb().users.map(sanitizeUser));
});

app.post("/api/users", requireSuperAdmin, async (req, res) => {
  const { full_name = "", email = "", password = "", role = "admin" } = req.body || {};
  const cleanEmail = email.trim().toLowerCase();
  const cleanRole = role === "super_admin" ? "super_admin" : "admin";
  if (usePostgres) {
    const dup = await pool.query("SELECT id FROM users WHERE LOWER(email)=$1", [cleanEmail]);
    if (dup.rows.length) return res.status(400).json({ detail: "Email already exists." });
    const { rows } = await pool.query("INSERT INTO users (full_name,email,password_hash,role,is_active) VALUES ($1,$2,$3,$4,true) RETURNING *", [full_name.trim(), cleanEmail, hashPassword(password), cleanRole]);
    await logAudit("CREATE_USER", "user", `Created ${rows[0].full_name}`, req.user);
    return res.status(201).json(sanitizeUser(rows[0]));
  }
  const db = readJsonDb();
  if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) return res.status(400).json({ detail: "Email already exists." });
  const created = { id: db.seq.users++, full_name: full_name.trim(), email: cleanEmail, password_hash: hashPassword(password), role: cleanRole, avatar_url: null, is_active: true, created_at: new Date().toISOString(), last_login_at: null };
  db.users.push(created);
  writeJsonDb(db);
  await logAudit("CREATE_USER", "user", `Created ${created.full_name}`, req.user);
  res.status(201).json(sanitizeUser(created));
});

app.patch("/api/users/:id", requireSuperAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const { full_name, email, role, is_active, new_password } = req.body || {};
  if (id === req.user.id && is_active === false) return res.status(400).json({ detail: "Cannot disable your own account." });
  if (usePostgres) {
    const ex = (await pool.query("SELECT * FROM users WHERE id=$1", [id])).rows[0];
    if (!ex) return res.status(404).json({ detail: "User not found." });
    const { rows } = await pool.query("UPDATE users SET full_name=$1,email=$2,role=$3,is_active=$4,password_hash=$5 WHERE id=$6 RETURNING *", [full_name ?? ex.full_name, email ?? ex.email, role ?? ex.role, is_active ?? ex.is_active, new_password ? hashPassword(new_password) : ex.password_hash, id]);
    await logAudit("UPDATE_USER", "user", `Updated ${rows[0].full_name}`, req.user);
    return res.json(sanitizeUser(rows[0]));
  }
  const db = readJsonDb();
  const u = db.users.find((x) => x.id === id);
  if (!u) return res.status(404).json({ detail: "User not found." });
  if (full_name !== undefined) u.full_name = full_name.trim();
  if (email !== undefined) u.email = email.trim().toLowerCase();
  if (role === "admin" || role === "super_admin") u.role = role;
  if (is_active !== undefined) u.is_active = Boolean(is_active);
  if (new_password) u.password_hash = hashPassword(new_password);
  writeJsonDb(db);
  await logAudit("UPDATE_USER", "user", `Updated ${u.full_name}`, req.user);
  res.json(sanitizeUser(u));
});

app.delete("/api/users/:id", requireSuperAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ detail: "Cannot delete your own account." });
  if (usePostgres) {
    const { rows } = await pool.query("DELETE FROM users WHERE id=$1 RETURNING email", [id]);
    if (!rows.length) return res.status(404).json({ detail: "User not found." });
    await logAudit("DELETE_USER", "user", `Deleted ${rows[0].email}`, req.user);
    return res.json({ deleted: true, id });
  }
  const db = readJsonDb();
  const idx = db.users.findIndex((x) => x.id === id);
  if (idx === -1) return res.status(404).json({ detail: "User not found." });
  const removed = db.users.splice(idx, 1)[0];
  writeJsonDb(db);
  await logAudit("DELETE_USER", "user", `Deleted ${removed.email}`, req.user);
  res.json({ deleted: true, id });
});

app.get("/api/audit", requireSuperAdmin, async (req, res) => {
  const act = req.query.action;
  if (usePostgres) {
    const { rows } = act && act !== "All" ? await pool.query("SELECT * FROM audit_logs WHERE action=$1 ORDER BY timestamp DESC LIMIT 300", [act]) : await pool.query("SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 300");
    return res.json(rows);
  }
  let logs = readJsonDb().audit_logs;
  if (act && act !== "All") logs = logs.filter((l) => l.action === act);
  res.json(logs.slice(0, 300));
});

// --- Super Admin ONLY: Silent Security Alerts ---
app.get("/api/security/alerts", requireSuperAdmin, async (_req, res) => {
  if (usePostgres) {
    const { rows } = await pool.query("SELECT * FROM security_alerts ORDER BY created_at DESC LIMIT 150");
    const unread_count = rows.filter((a) => !a.is_read).length;
    return res.json({ unread_count, alerts: rows });
  }
  const alerts = readJsonDb().security_alerts || [];
  const unread_count = alerts.filter((a) => !a.is_read).length;
  res.json({ unread_count, alerts: alerts.slice(0, 150) });
});

app.post("/api/security/alerts/:id/read", requireSuperAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (usePostgres) {
    await pool.query("UPDATE security_alerts SET is_read=true WHERE id=$1", [id]);
    return res.json({ ok: true, id });
  }
  const db = readJsonDb();
  const alert = (db.security_alerts || []).find((a) => a.id === id);
  if (alert) {
    alert.is_read = true;
    writeJsonDb(db);
  }
  res.json({ ok: true, id });
});

app.post("/api/security/alerts/read-all", requireSuperAdmin, async (_req, res) => {
  if (usePostgres) {
    await pool.query("UPDATE security_alerts SET is_read=true WHERE is_read=false");
    return res.json({ ok: true });
  }
  const db = readJsonDb();
  (db.security_alerts || []).forEach((a) => (a.is_read = true));
  writeJsonDb(db);
  res.json({ ok: true });
});

// --- Sheet URL, Webhook & Categories ---
async function getAppSetting(key, fallback = "") {
  if (usePostgres) {
    try {
      const { rows } = await pool.query("SELECT value FROM app_settings WHERE key=$1", [key]);
      return rows[0]?.value || fallback;
    } catch {
      return fallback;
    }
  }
  return readJsonDb().settings?.[key] || fallback;
}

async function setAppSetting(key, value) {
  if (usePostgres) {
    await pool.query(
      "INSERT INTO app_settings (key,value,updated_at) VALUES ($1,$2,NOW()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()",
      [key, value]
    );
  } else {
    const db = readJsonDb();
    db.settings = db.settings || {};
    db.settings[key] = value;
    writeJsonDb(db);
  }
}

function formatSlstDateTime(isoStr) {
  try {
    const d = new Date(isoStr || Date.now());
    const slst = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
    return slst.toISOString().replace("T", " ").slice(0, 19);
  } catch {
    return String(isoStr || "");
  }
}

function getBaseUrl(req) {
  if (!req) return "";
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "http").split(",")[0].trim();
  const host = req.headers["x-forwarded-host"] || req.get("host") || "";
  return host ? `${proto}://${host}` : "";
}

function extractSheetIdFromUrl(urlStr) {
  const m = String(urlStr || "").match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return m ? m[1] : GOOGLE_SHEET_ID;
}

async function getServiceAccountAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const claim = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    })
  ).toString("base64url");
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const sig = signer.sign(sa.private_key, "base64url");
  const jwt = `${header}.${claim}.${sig}`;
  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(jwt)}`,
  });
  const data = await resp.json();
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "Service account OAuth failed");
  }
  return data.access_token;
}

function loadServiceAccount() {
  try {
    if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
      return JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    }
    const saPath = path.join(__dirname, "service_account.json");
    if (fs.existsSync(saPath)) {
      return JSON.parse(fs.readFileSync(saPath, "utf8"));
    }
  } catch {}
  return null;
}

async function syncBillsToGoogleSheet(req = null) {
  const sheetUrl = await getAppSetting(
    "google_sheet_url",
    GOOGLE_SHEET_ID ? `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/edit` : ""
  );
  const sheetId = extractSheetIdFromUrl(sheetUrl);
  const webhookUrl = (await getAppSetting("google_sheet_webhook_url", GOOGLE_SHEET_WEBHOOK_URL)).trim();
  const baseUrl = getBaseUrl(req);

  const bills = (await getAllBillsRaw()).reverse(); // chronological: Row 5 = Bill #1
  const dataRows = bills.map((b, i) => {
    const r = i + 5;
    let fileCell = "";
    if (b.file_url) {
      const fullUrl = b.file_url.startsWith("http")
        ? b.file_url
        : baseUrl
        ? `${baseUrl}${b.file_url.startsWith("/") ? "" : "/"}${b.file_url}`
        : b.file_url;
      fileCell = fullUrl.startsWith("http") ? `=HYPERLINK("${fullUrl}","View Bill")` : fullUrl;
    }
    return [
      "=ROW()-4",
      formatSlstDateTime(b.entry_timestamp),
      b.bill_date ? String(b.bill_date).slice(0, 10) : "",
      b.invoice_number || "",
      b.category || "Other",
      b.vendor_name || "",
      b.item_summary || "",
      Number(b.quantity || 1),
      Number(b.subtotal || 0),
      Number(b.tax_amount || 0),
      `=I${r}+J${r}`,
      b.status || "Pending Review",
      fileCell,
      b.checker || "Unassigned",
      b.decision || "Pending",
    ];
  });

  // Method 1: Google Apps Script Webhook (zero OAuth / works out-of-the-box)
  if (webhookUrl && webhookUrl.startsWith("http")) {
    try {
      const resp = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "follow",
        body: JSON.stringify({
          action: "sync_bills",
          tab_name: GOOGLE_SHEET_TAB_NAME,
          rows: dataRows,
        }),
      });
      const text = await resp.text();
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch {}
      if (resp.ok && (!parsed || parsed.ok !== false)) {
        return {
          synced: true,
          method: "apps_script_webhook",
          rows_synced: dataRows.length,
          sheet_url: sheetUrl,
          message: `Synced ${dataRows.length} bill(s) to Google Sheet (${GOOGLE_SHEET_TAB_NAME})!`,
        };
      }
      return {
        synced: false,
        sheet_url: sheetUrl,
        error: parsed?.error || `Webhook returned HTTP ${resp.status}`,
      };
    } catch (err) {
      return {
        synced: false,
        sheet_url: sheetUrl,
        error: `Google Sheet webhook failed: ${err.message}`,
      };
    }
  }

  // Method 2: Google Service Account JSON (if present)
  const sa = loadServiceAccount();
  if (sa && sheetId) {
    try {
      const token = await getServiceAccountAccessToken(sa);
      const tabEnc = encodeURIComponent(`'${GOOGLE_SHEET_TAB_NAME}'!A5:O1000`);
      await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${tabEnc}:clear`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (dataRows.length > 0) {
        const writeRange = encodeURIComponent(`'${GOOGLE_SHEET_TAB_NAME}'!A5:O${4 + dataRows.length}`);
        const wr = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${writeRange}?valueInputOption=USER_ENTERED`,
          {
            method: "PUT",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ values: dataRows }),
          }
        );
        if (!wr.ok) {
          const errText = await wr.text();
          throw new Error(`Sheets API HTTP ${wr.status}: ${errText.slice(0, 180)}`);
        }
      }
      return {
        synced: true,
        method: "service_account",
        rows_synced: dataRows.length,
        sheet_url: sheetUrl,
        message: `Synced ${dataRows.length} bill(s) to Google Sheet (${GOOGLE_SHEET_TAB_NAME})!`,
      };
    } catch (err) {
      return {
        synced: false,
        sheet_url: sheetUrl,
        error: `Google Sheets API error: ${err.message}`,
      };
    }
  }

  return {
    synced: false,
    sheet_url: sheetUrl,
    error: "Google Sheet Auto-Sync URL is not connected yet. Open Update → Auto-Sync Setup to connect your HTSK Bills sheet in 1 minute.",
  };
}

app.get("/api/settings/sheet-url", async (_req, res) => {
  const fallback = GOOGLE_SHEET_ID ? `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/edit` : "";
  const google_sheet_url = await getAppSetting("google_sheet_url", fallback);
  const google_sheet_webhook_url = await getAppSetting("google_sheet_webhook_url", GOOGLE_SHEET_WEBHOOK_URL);
  res.json({ google_sheet_url, google_sheet_webhook_url });
});

app.put("/api/settings/sheet-url", requireAuth, async (req, res) => {
  const clean = (req.body?.google_sheet_url || "").trim();
  await setAppSetting("google_sheet_url", clean);
  if (typeof req.body?.google_sheet_webhook_url === "string") {
    await setAppSetting("google_sheet_webhook_url", req.body.google_sheet_webhook_url.trim());
  }
  await logAudit("UPDATE_SHEET_URL", "settings", `Updated Google Sheet URL to ${clean}`, req.user, req);
  if (req.user && req.user.role !== "super_admin") {
    await createSecurityAlert({
      severity: "high",
      event_type: "UPDATE_SHEET_URL",
      user: req.user,
      title: `${req.user.full_name} changed the Google Sheet URL`,
      details: `New URL: ${clean}`,
      req,
    });
  }
  res.json({
    google_sheet_url: clean,
    google_sheet_webhook_url: await getAppSetting("google_sheet_webhook_url", GOOGLE_SHEET_WEBHOOK_URL),
    saved: true,
  });
});

app.put("/api/settings/sheet-webhook", requireAuth, async (req, res) => {
  const clean = (req.body?.google_sheet_webhook_url || "").trim();
  await setAppSetting("google_sheet_webhook_url", clean);
  await logAudit("UPDATE_SHEET_WEBHOOK", "settings", `Updated Google Sheet Auto-Sync Webhook`, req.user, req);
  if (req.user && req.user.role !== "super_admin") {
    await createSecurityAlert({
      severity: "high",
      event_type: "UPDATE_SHEET_WEBHOOK",
      user: req.user,
      title: `${req.user.full_name} changed the Google Sheet Auto-Sync Webhook`,
      details: `Webhook updated by Admin.`,
      req,
    });
  }
  const syncResult = clean ? await syncBillsToGoogleSheet(req) : { synced: false, error: "Webhook cleared." };
  res.json({ google_sheet_webhook_url: clean, saved: true, sync_result: syncResult });
});

app.get("/api/categories", async (_req, res) => {
  if (usePostgres) return res.json((await pool.query("SELECT id,name,color,is_default FROM categories ORDER BY is_default DESC, name ASC")).rows);
  res.json(readJsonDb().categories);
});

app.post("/api/categories", async (req, res) => {
  const { name = "", color = "sky" } = req.body || {};
  const clean = name.trim();
  if (clean.length < 2) return res.status(400).json({ detail: "Category name too short." });
  if (usePostgres) {
    const { rows } = await pool.query("INSERT INTO categories (name,color,is_default) VALUES ($1,$2,false) ON CONFLICT (name) DO UPDATE SET color=categories.color RETURNING id,name,color,is_default", [clean, color]);
    return res.status(201).json(rows[0]);
  }
  const db = readJsonDb();
  const exists = db.categories.find((c) => c.name.toLowerCase() === clean.toLowerCase());
  if (exists) return res.status(201).json(exists);
  const created = { id: db.seq.categories++, name: clean, color, is_default: false };
  db.categories.push(created);
  writeJsonDb(db);
  res.status(201).json(created);
});

app.delete("/api/categories/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (usePostgres) {
    const { rows } = await pool.query("DELETE FROM categories WHERE id=$1 AND is_default=false RETURNING id", [id]);
    if (!rows.length) return res.status(400).json({ detail: "Cannot delete built-in category." });
    return res.json({ deleted: true, id });
  }
  const db = readJsonDb();
  const idx = db.categories.findIndex((c) => c.id === id && !c.is_default);
  if (idx === -1) return res.status(400).json({ detail: "Cannot delete built-in category." });
  db.categories.splice(idx, 1);
  writeJsonDb(db);
  res.json({ deleted: true, id });
});

// --- Bills & Upload ---
async function getAllBillsRaw() {
  if (usePostgres) {
    const billsRows = (await pool.query("SELECT * FROM bills ORDER BY entry_timestamp DESC, id DESC")).rows;
    try {
      const itemsRows = (await pool.query("SELECT * FROM bill_items ORDER BY id ASC")).rows;
      const byBill = new Map();
      for (const it of itemsRows) {
        if (!byBill.has(it.bill_id)) byBill.set(it.bill_id, []);
        byBill.get(it.bill_id).push({
          id: it.id,
          description: it.description,
          quantity: Number(it.quantity || 1),
          unit_price: Number(it.unit_price || 0),
          line_total: Number(it.line_total || 0),
        });
      }
      return billsRows.map((b) => ({ ...b, line_items: byBill.get(b.id) || [] }));
    } catch {
      return billsRows.map((b) => ({ ...b, line_items: [] }));
    }
  }
  return [...readJsonDb().bills].sort((a, b) => new Date(b.entry_timestamp) - new Date(a.entry_timestamp));
}

app.post("/api/bills/upload-extract", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ detail: "No file uploaded." });
  const safeName = `${Date.now()}_${crypto.randomBytes(3).toString("hex")}_${req.file.originalname.replace(/[^a-zA-Z0-9._-]+/g, "_")}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, safeName), req.file.buffer);

  let extracted = {
    vendor_name: "",
    category: "Other",
    invoice_number: null,
    account_number: null,
    bill_date: new Date().toISOString().slice(0, 10),
    due_date: null,
    item_summary: req.file.originalname,
    quantity: 1,
    currency: DEFAULT_CURRENCY,
    subtotal: 0,
    tax_amount: 0,
    discount_amount: 0,
    total_amount: 0,
    payment_method: null,
    confidence: 0,
    line_items: [],
  };
  let ai_used = false;
  let ai_warning = null;

  if (GEMINI_API_KEY && GEMINI_API_KEY.startsWith("AIza")) {
    try {
      const contentType = req.file.mimetype === "application/pdf" ? "document" : "image";
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/interactions?key=${encodeURIComponent(GEMINI_API_KEY)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: GEMINI_MODEL,
            input: [
              { type: "text", text: "Extract Sri Lankan bill/invoice details in LKR JSON." },
              { type: contentType, data: req.file.buffer.toString("base64"), mime_type: req.file.mimetype },
            ],
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: {
                type: "object",
                properties: {
                  vendor_name: { type: "string" },
                  category: { type: "string" },
                  invoice_number: { type: "string" },
                  bill_date: { type: "string" },
                  item_summary: { type: "string" },
                  quantity: { type: "integer" },
                  subtotal: { type: "number" },
                  tax_amount: { type: "number" },
                  total_amount: { type: "number" },
                  confidence: { type: "number" },
                },
                required: ["vendor_name", "category", "total_amount"],
              },
            },
          }),
        }
      );
      if (resp.ok) {
        const json = await resp.json();
        const textOut = json.output_text || json.outputs?.[json.outputs.length - 1]?.text;
        if (textOut) {
          extracted = { ...extracted, ...JSON.parse(textOut), currency: DEFAULT_CURRENCY };
          ai_used = true;
        }
      }
    } catch (err) {
      ai_warning = `AI extraction error: ${err.message}`;
    }
  } else {
    ai_warning = "Bill uploaded! Add GEMINI_API_KEY (AIza...) in .env for automatic AI scanning, or enter details on the right.";
  }

  res.json({
    extracted,
    file_name: safeName,
    file_mime_type: req.file.mimetype,
    storage_provider: "local",
    drive_file_id: null,
    file_url: `/api/files/${safeName}`,
    ai_used,
    ai_warning,
    duplicate_warning: null,
  });
});

app.get("/api/bills/calendar", async (req, res) => {
  const year = Number(req.query.year);
  const month = Number(req.query.month);
  let rows = await getAllBillsRaw();
  if (req.query.category && req.query.category !== "All") rows = rows.filter((b) => b.category === req.query.category);
  if (req.query.status && req.query.status !== "All") rows = rows.filter((b) => b.status === req.query.status);
  const days = {};
  const ymPrefix = `${year}-${String(month).padStart(2, "0")}-`;
  for (const b of rows) {
    const keys = new Set();
    const ed = toSlstDateStr(b.entry_timestamp);
    if (ed.startsWith(ymPrefix)) keys.add(ed);
    if (b.bill_date) {
      const bd = String(b.bill_date).slice(0, 10);
      if (bd.startsWith(ymPrefix)) keys.add(bd);
    }
    for (const k of keys) {
      if (!days[k]) days[k] = { count: 0, total_lkr: 0 };
      days[k].count += 1;
      days[k].total_lkr = Number((days[k].total_lkr + Number(b.total_amount || 0)).toFixed(2));
    }
  }
  res.json({ year, month, days });
});

app.get("/api/bills", async (req, res) => {
  const { year, month, day, category, status, search } = req.query;
  let rows = await getAllBillsRaw();
  if (day) {
    rows = rows.filter((b) => String(b.bill_date || "").slice(0, 10) === day || toSlstDateStr(b.entry_timestamp) === day);
  } else {
    if (year && month) {
      const ym = `${year}-${String(month).padStart(2, "0")}`;
      rows = rows.filter((b) => String(b.bill_date || "").startsWith(ym) || toSlstDateStr(b.entry_timestamp).startsWith(ym));
    } else if (year) {
      rows = rows.filter((b) => String(b.bill_date || "").startsWith(String(year)) || toSlstDateStr(b.entry_timestamp).startsWith(String(year)));
    }
  }
  if (category && category !== "All") rows = rows.filter((b) => b.category === category);
  if (status && status !== "All") rows = rows.filter((b) => b.status === status);
  if (search && String(search).trim()) {
    const q = String(search).trim().toLowerCase();
    rows = rows.filter((b) => [b.vendor_name, b.item_summary, b.invoice_number, b.category, b.checker].some((v) => String(v || "").toLowerCase().includes(q)));
  }
  res.json(rows.map((r) => ({ ...r, line_items: r.line_items || [] })));
});

app.post("/api/bills", optionalAuth, async (req, res) => {
  const b = req.body || {};
  const vName = (b.vendor_name || "Unknown Vendor").trim();
  const now = new Date().toISOString();
  if (usePostgres) {
    const vRes = await pool.query("INSERT INTO vendors (name,category_hint) VALUES ($1,$2) ON CONFLICT (name) DO UPDATE SET name=vendors.name RETURNING id", [vName, b.category || "Other"]);
    const { rows } = await pool.query(
      `INSERT INTO bills (bill_date,invoice_number,category,vendor_id,vendor_name,item_summary,quantity,currency,subtotal,tax_amount,discount_amount,total_amount,status,decision,checker,file_name,file_mime_type,storage_provider,drive_file_id,file_url,ai_confidence,source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING *`,
      [b.bill_date || null, b.invoice_number || null, b.category || "Other", vRes.rows[0].id, vName, b.item_summary || "", Number(b.quantity || 1), b.currency || "LKR", Number(b.subtotal || 0), Number(b.tax_amount || 0), Number(b.discount_amount || 0), Number(b.total_amount || 0), b.status || "Pending Review", b.decision || "Pending", b.checker || req.user?.full_name || "Admin", b.file_name || null, b.file_mime_type || null, b.storage_provider || "local", b.drive_file_id || null, b.file_url || null, b.ai_confidence ?? null, b.source || "manual_upload"]
    );
    const savedItems = [];
    const incomingItems = Array.isArray(b.line_items) ? b.line_items : [];
    for (const it of incomingItems) {
      if (!it || !String(it.description || "").trim()) continue;
      const ir = await pool.query(
        "INSERT INTO bill_items (bill_id,description,quantity,unit_price,line_total) VALUES ($1,$2,$3,$4,$5) RETURNING *",
        [rows[0].id, String(it.description).trim().slice(0, 300), Number(it.quantity || 1), Number(it.unit_price || 0), Number(it.line_total || 0)]
      );
      savedItems.push({
        id: ir.rows[0].id,
        description: ir.rows[0].description,
        quantity: Number(ir.rows[0].quantity),
        unit_price: Number(ir.rows[0].unit_price),
        line_total: Number(ir.rows[0].line_total),
      });
    }
    await logAudit("CREATE_BILL", "bill", `Added bill #${rows[0].id}: ${vName} (${rows[0].category}) · Qty ${rows[0].quantity} · Rs. ${Number(rows[0].total_amount).toFixed(2)}`, req.user, req);
    const sheet_sync = await syncBillsToGoogleSheet(req);
    return res.status(201).json({ ...rows[0], line_items: savedItems, sheet_sync });
  }
  const db = readJsonDb();
  const created = {
    id: db.seq.bills++,
    entry_timestamp: now,
    updated_at: now,
    bill_date: b.bill_date || null,
    due_date: null,
    invoice_number: b.invoice_number || null,
    account_number: null,
    category: b.category || "Other",
    vendor_name: vName,
    item_summary: b.item_summary || "",
    quantity: Number(b.quantity || 1),
    currency: b.currency || "LKR",
    subtotal: Number(b.subtotal || 0),
    tax_amount: Number(b.tax_amount || 0),
    discount_amount: Number(b.discount_amount || 0),
    total_amount: Number(b.total_amount || 0),
    payment_method: null,
    status: b.status || "Pending Review",
    decision: b.decision || "Pending",
    checker: b.checker || req.user?.full_name || "Admin",
    notes: null,
    file_name: b.file_name || null,
    file_mime_type: b.file_mime_type || null,
    storage_provider: b.storage_provider || "local",
    drive_file_id: b.drive_file_id || null,
    file_url: b.file_url || null,
    ai_confidence: b.ai_confidence ?? null,
    source: b.source || "manual_upload",
    line_items: Array.isArray(b.line_items)
      ? b.line_items
          .filter((it) => it && String(it.description || "").trim())
          .map((it, idx) => ({
            id: idx + 1,
            description: String(it.description).trim().slice(0, 300),
            quantity: Number(it.quantity || 1),
            unit_price: Number(it.unit_price || 0),
            line_total: Number(it.line_total || 0),
          }))
      : [],
  };
  db.bills.unshift(created);
  writeJsonDb(db);
  await logAudit("CREATE_BILL", "bill", `Added bill #${created.id}: ${vName} (${created.category}) · Qty ${created.quantity} · Rs. ${Number(created.total_amount).toFixed(2)}`, req.user, req);
  const sheet_sync = await syncBillsToGoogleSheet(req);
  res.status(201).json({ ...created, sheet_sync });
});

app.patch("/api/bills/:id", optionalAuth, async (req, res) => {
  const id = Number(req.params.id);
  const allowed = ["bill_date", "invoice_number", "category", "vendor_name", "item_summary", "quantity", "subtotal", "tax_amount", "total_amount", "status", "decision", "checker", "notes"];
  if (usePostgres) {
    const prevRes = await pool.query("SELECT * FROM bills WHERE id=$1", [id]);
    const prev = prevRes.rows[0];
    if (!prev) return res.status(404).json({ detail: "Bill not found." });
    const sets = [];
    const params = [];
    const diffs = [];
    for (const k of allowed) {
      if (req.body && req.body[k] !== undefined) {
        if (String(prev[k] ?? "") !== String(req.body[k] ?? "")) {
          diffs.push(`${k}: ${prev[k] ?? "—"} -> ${req.body[k]}`);
        }
        params.push(req.body[k]);
        sets.push(`${k}=$${params.length}`);
      }
    }
    if (!sets.length) return res.status(400).json({ detail: "No fields to update." });
    sets.push("updated_at=NOW()");
    params.push(id);
    const { rows } = await pool.query(`UPDATE bills SET ${sets.join(",")} WHERE id=$${params.length} RETURNING *`, params);
    const diffMsg = diffs.length ? diffs.join(" · ") : "No value change";
    await logAudit("UPDATE_BILL", "bill", `Updated bill #${id} (${rows[0].vendor_name}): ${diffMsg}`, req.user, req);
    if (req.user && req.user.role !== "super_admin" && diffs.length) {
      await createSecurityAlert({
        severity: "medium",
        event_type: "UPDATE_BILL",
        user: req.user,
        title: `${req.user.full_name} edited bill #${id} (${rows[0].vendor_name})`,
        details: diffMsg,
        req,
      });
    }
    syncBillsToGoogleSheet(req).catch(() => {});
    return res.json({ ...rows[0], line_items: [], sheet_sync: { synced: true, background: true } });
  }
  const db = readJsonDb();
  const bill = db.bills.find((x) => x.id === id);
  if (!bill) return res.status(404).json({ detail: "Bill not found." });
  const diffs = [];
  for (const k of allowed) {
    if (req.body && req.body[k] !== undefined) {
      if (String(bill[k] ?? "") !== String(req.body[k] ?? "")) {
        diffs.push(`${k}: ${bill[k] ?? "—"} -> ${req.body[k]}`);
      }
      bill[k] = req.body[k];
    }
  }
  bill.updated_at = new Date().toISOString();
  writeJsonDb(db);
  const diffMsg = diffs.length ? diffs.join(" · ") : "No value change";
  await logAudit("UPDATE_BILL", "bill", `Updated bill #${id} (${bill.vendor_name}): ${diffMsg}`, req.user, req);
  if (req.user && req.user.role !== "super_admin" && diffs.length) {
    await createSecurityAlert({
      severity: "medium",
      event_type: "UPDATE_BILL",
      user: req.user,
      title: `${req.user.full_name} edited bill #${id} (${bill.vendor_name})`,
      details: diffMsg,
      req,
    });
  }
  syncBillsToGoogleSheet(req).catch(() => {});
  res.json({ ...bill, sheet_sync: { synced: true, background: true } });
});

app.delete("/api/bills/:id", optionalAuth, async (req, res) => {
  const id = Number(req.params.id);
  let deletedBill = null;
  if (usePostgres) {
    const { rows } = await pool.query("DELETE FROM bills WHERE id=$1 RETURNING *", [id]);
    if (!rows.length) return res.status(404).json({ detail: "Bill not found." });
    deletedBill = rows[0];
  } else {
    const db = readJsonDb();
    const idx = db.bills.findIndex((x) => x.id === id);
    if (idx === -1) return res.status(404).json({ detail: "Bill not found." });
    deletedBill = db.bills.splice(idx, 1)[0];
    writeJsonDb(db);
  }
  const info = `${deletedBill.vendor_name} (#${deletedBill.invoice_number || id}) · ${deletedBill.category} · Rs. ${Number(deletedBill.total_amount || 0).toFixed(2)}`;
  await logAudit("DELETE_BILL", "bill", `Deleted bill #${id}: ${info}`, req.user, req);
  if (!req.user || req.user.role !== "super_admin") {
    await createSecurityAlert({
      severity: "high",
      event_type: "DELETE_BILL",
      user: req.user,
      title: `${req.user?.full_name || "Admin"} deleted bill #${id} (${deletedBill.vendor_name})`,
      details: info,
      req,
    });
  }
  syncBillsToGoogleSheet(req).catch(() => {});
  res.json({ deleted: true, id, sheet_sync: { synced: true, background: true } });
});

app.get("/api/bills/export/csv", async (_req, res) => {
  const rows = await getAllBillsRaw();
  const lines = ["No,Entry Date & Time,Bill Date,Invoice No,Category,Vendor,Item,Qty,Subtotal,Tax,Total Cost (LKR),Status,Decision,Checker,File Link"];
  rows.forEach((b, i) => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    lines.push([i + 1, b.entry_timestamp, b.bill_date || "", b.invoice_number || "", b.category, b.vendor_name, b.item_summary, b.quantity, b.subtotal, b.tax_amount, b.total_amount, b.status, b.decision, b.checker, b.file_url || ""].map(esc).join(","));
  });
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", 'attachment; filename="htsk_bills.csv"');
  res.send(lines.join("\n"));
});

app.get("/api/analytics/summary", async (_req, res) => {
  const rows = await getAllBillsRaw();
  const total_bills = rows.length;
  const total_spend = rows.reduce((s, b) => s + Number(b.total_amount || 0), 0);
  const total_sub = rows.reduce((s, b) => s + Number(b.subtotal || 0), 0);
  const total_tax = rows.reduce((s, b) => s + Number(b.tax_amount || 0), 0);
  const byCat = {};
  const byVendor = {};
  for (const b of rows) {
    const amt = Number(b.total_amount || 0);
    byCat[b.category] = byCat[b.category] || { category: b.category, count: 0, total_lkr: 0 };
    byCat[b.category].count += 1;
    byCat[b.category].total_lkr = Number((byCat[b.category].total_lkr + amt).toFixed(2));
    byVendor[b.vendor_name] = byVendor[b.vendor_name] || { vendor_name: b.vendor_name, category: b.category, count: 0, total_lkr: 0 };
    byVendor[b.vendor_name].count += 1;
    byVendor[b.vendor_name].total_lkr = Number((byVendor[b.vendor_name].total_lkr + amt).toFixed(2));
  }
  const cats = Object.values(byCat).sort((a, b) => b.total_lkr - a.total_lkr);
  const vendors = Object.values(byVendor).sort((a, b) => b.total_lkr - a.total_lkr);
  res.json({
    currency: "LKR",
    kpis: {
      total_bills,
      total_subtotal_lkr: Number(total_sub.toFixed(2)),
      total_spend_lkr: Number(total_spend.toFixed(2)),
      total_tax_lkr: Number(total_tax.toFixed(2)),
      avg_bill_lkr: total_bills ? Number((total_spend / total_bills).toFixed(2)) : 0,
      max_bill_lkr: total_bills ? Math.max(...rows.map((r) => Number(r.total_amount || 0))) : 0,
      min_bill_lkr: total_bills ? Math.min(...rows.map((r) => Number(r.total_amount || 0))) : 0,
      pending_review: rows.filter((r) => r.status === "Pending Review").length,
      verified: rows.filter((r) => r.status === "Verified").length,
      paid: rows.filter((r) => r.status === "Paid").length,
      approved: rows.filter((r) => r.decision === "Approve").length,
      top_vendor: vendors[0]?.vendor_name || "—",
      top_category: cats[0]?.category || "—",
    },
    by_category: cats,
    by_vendor: vendors,
    by_month: [],
    by_item: [],
  });
});

app.get("/api/sheets/status", async (_req, res) => {
  const sheetUrl = await getAppSetting(
    "google_sheet_url",
    GOOGLE_SHEET_ID ? `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/edit` : ""
  );
  const webhookUrl = (await getAppSetting("google_sheet_webhook_url", GOOGLE_SHEET_WEBHOOK_URL)).trim();
  const sa = loadServiceAccount();
  const ready = Boolean((webhookUrl && webhookUrl.startsWith("http")) || sa);
  res.json({
    sheet_id: extractSheetIdFromUrl(sheetUrl) || null,
    tab_name: GOOGLE_SHEET_TAB_NAME,
    sheet_url: sheetUrl || null,
    auto_sync_enabled: ready,
    api_ready: ready,
    webhook_configured: Boolean(webhookUrl && webhookUrl.startsWith("http")),
  });
});

app.post("/api/sheets/sync", async (req, res) => {
  const result = await syncBillsToGoogleSheet(req);
  res.json(result);
});

app.get("/api/sheets/export/formulas-tsv", async (_req, res) => {
  const rows = (await getAllBillsRaw()).reverse();
  const out = [
    ["HTSK BILLS & EXPENSE LOG — SRI LANKA (LKR)", ...Array(13).fill(""), "Auto-Calculated"].join("\t"),
    ["Total Bills", "=COUNTA(F5:F)", "Total Spend (LKR)", "=SUM(K5:K)", "Total Tax (LKR)", "=SUM(J5:J)", "Avg Bill (LKR)", "=IFERROR(AVERAGE(K5:K),0)", "Pending", '=COUNTIF(L5:L,"Pending Review")', "Verified", '=COUNTIF(L5:L,"Verified")', "Paid", '=COUNTIF(L5:L,"Paid")', '=COUNTIF(O5:O,"Approve")&" Approved"'].join("\t"),
    Array(15).fill("").join("\t"),
    ["No", "Entry Date & Time (SLST)", "Bill Date", "Invoice / Bill No", "Category", "Vendor / Company", "Item / Description", "Qty", "Subtotal (LKR)", "Tax (LKR)", "Total Cost (LKR)", "Status", "Bill File Link", "Checker", "Decision"].join("\t"),
  ];
  rows.forEach((b, i) => {
    const r = i + 5;
    out.push(["=ROW()-4", b.entry_timestamp, b.bill_date || "", b.invoice_number || "", b.category, b.vendor_name, b.item_summary || "", b.quantity, b.subtotal, b.tax_amount, `=I${r}+J${r}`, b.status, b.file_url || "", b.checker, b.decision].join("\t"));
  });
  res.type("text/plain").send(out.join("\n"));
});

app.get("/api/automation/portals", (_req, res) => res.json({ portals: [] }));
app.get("/api/automation/runs", (_req, res) => res.json([]));

// --- Serve Built React SPA (with fast caching for hashed assets) ---
app.use(
  "/assets",
  express.static(path.join(PUBLIC_DIR, "assets"), { maxAge: "7d", immutable: true })
);
app.use(express.static(PUBLIC_DIR, { maxAge: "1h" }));
app.get("*", (_req, res) => {
  res.setHeader("Cache-Control", "no-cache");
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

// Start listening IMMEDIATELY (never crash IIS / iisnode on DB startup!)
app.listen(PORT, () => {
  console.log(`HTSK Bill Calculator listening on port ${PORT}`);
  tryInitPostgres();
});

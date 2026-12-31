/* 3nd3r TV backend API & WebSocket server (Node 22+ with built-in node:sqlite + ws) */
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { WebSocketServer } = require("ws");
const { IrcRelay } = require("./irc-relay");
const { getProviderConfig, listConfiguredProviders, buildAuthorizeUrl, exchangeCodeForProfile } = require("./oauth");

const PORT = parseInt(process.env.PORT || "8790", 10);
const HOST = process.env.HOST || "127.0.0.1";
const DB_PATH = process.env.TV_DB_PATH || path.join(__dirname, "data", "tv.db");
const CHANNELS_JSON = process.env.TV_CHANNELS_JSON || path.join(__dirname, "..", "site", "channels.json");
const ADMIN_SECRET_FILE = process.env.TV_ADMIN_SECRET_FILE || "/etc/3nd3r-tv/admin.secret";

const ALLOWED_EMOJIS = ["🔥", "😂", "❤️", "😮", "👍", "💀"];
const EMOJI_SET = new Set(ALLOWED_EMOJIS);
const CHAT_MAX_LEN = 240;
const CHAT_HISTORY_LIMIT = 50;

// Ensure DB directory exists
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;

  CREATE TABLE IF NOT EXISTS reaction_counts (
    channel TEXT NOT NULL,
    emoji TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (channel, emoji)
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel TEXT NOT NULL,
    nick TEXT NOT NULL,
    user_id INTEGER,
    source TEXT NOT NULL DEFAULT 'web',
    text TEXT NOT NULL,
    ip TEXT,
    created_at INTEGER NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_chat_ch_id ON chat_messages(channel, id);

  CREATE TABLE IF NOT EXISTS chat_bans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL CHECK(kind IN ('ip', 'nick')),
    value TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    expires_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_bans_kv ON chat_bans(kind, value);

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    nick TEXT NOT NULL,
    nick_lower TEXT NOT NULL UNIQUE,
    avatar_url TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(provider, provider_id)
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(expires_at);

  CREATE TABLE IF NOT EXISTS user_favorites (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, channel)
  );
`);

const stmtGetCounts = db.prepare("SELECT emoji, count FROM reaction_counts WHERE channel = ?");
const stmtIncReaction = db.prepare(`
  INSERT INTO reaction_counts (channel, emoji, count, updated_at)
  VALUES (?, ?, 1, ?)
  ON CONFLICT(channel, emoji) DO UPDATE SET count = count + 1, updated_at = excluded.updated_at
`);
const stmtInsertChat = db.prepare(`
  INSERT INTO chat_messages (channel, nick, user_id, source, text, ip, created_at, deleted)
  VALUES (?, ?, ?, ?, ?, ?, ?, 0)
`);
const stmtRecentChat = db.prepare(`
  SELECT id, channel, nick, user_id, source, text, created_at
  FROM chat_messages
  WHERE channel = ? AND deleted = 0
  ORDER BY id DESC
  LIMIT ?
`);
const stmtAdminChat = db.prepare(`
  SELECT id, channel, nick, source, text, ip, created_at, deleted
  FROM chat_messages
  WHERE channel = ?
  ORDER BY id DESC
  LIMIT ?
`);
const stmtDeleteChat = db.prepare("UPDATE chat_messages SET deleted = 1 WHERE id = ?");
const stmtGetChatById = db.prepare("SELECT id, channel FROM chat_messages WHERE id = ?");
const stmtCheckBan = db.prepare(`
  SELECT id, kind, value, reason, expires_at
  FROM chat_bans
  WHERE ((kind = 'ip' AND value = ?) OR (kind = 'nick' AND value = ?))
    AND (expires_at IS NULL OR expires_at > ?)
  LIMIT 1
`);
const stmtInsertBan = db.prepare(`
  INSERT INTO chat_bans (kind, value, reason, created_at, expires_at)
  VALUES (?, ?, ?, ?, ?)
`);
const stmtListBans = db.prepare(`
  SELECT id, kind, value, reason, created_at, expires_at
  FROM chat_bans
  WHERE expires_at IS NULL OR expires_at > ?
  ORDER BY id DESC
  LIMIT 200
`);
const stmtDeleteBanById = db.prepare("DELETE FROM chat_bans WHERE id = ?");
const stmtDeleteBanByKV = db.prepare("DELETE FROM chat_bans WHERE kind = ? AND value = ?");

// User, session & favorites statements
const stmtFindUserByProvider = db.prepare("SELECT id, provider, provider_id, nick, avatar_url FROM users WHERE provider = ? AND provider_id = ?");
const stmtFindUserByNick = db.prepare("SELECT id, nick FROM users WHERE nick_lower = ?");
const stmtInsertUser = db.prepare(`
  INSERT INTO users (provider, provider_id, nick, nick_lower, avatar_url, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);
const stmtUpdateUserAvatar = db.prepare("UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?");
const stmtUpdateUserNick = db.prepare("UPDATE users SET nick = ?, nick_lower = ?, updated_at = ? WHERE id = ?");
const stmtInsertSession = db.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)");
const stmtFindSession = db.prepare(`
  SELECT s.token_hash, s.expires_at, u.id AS user_id, u.provider, u.nick, u.avatar_url
  FROM sessions s JOIN users u ON u.id = s.user_id
  WHERE s.token_hash = ? AND s.expires_at > ?
`);
const stmtDeleteSession = db.prepare("DELETE FROM sessions WHERE token_hash = ?");
const stmtPruneSessions = db.prepare("DELETE FROM sessions WHERE expires_at <= ?");
const stmtGetUserFavs = db.prepare("SELECT channel FROM user_favorites WHERE user_id = ? ORDER BY created_at ASC");
const stmtClearUserFavs = db.prepare("DELETE FROM user_favorites WHERE user_id = ?");
const stmtInsertUserFav = db.prepare("INSERT OR IGNORE INTO user_favorites (user_id, channel, created_at) VALUES (?, ?, ?)");

const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
const oauthStates = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of oauthStates) if (v.exp <= now) oauthStates.delete(k);
  try { stmtPruneSessions.run(now); } catch {}
}, 300_000).unref();

function parseCookies(req) {
  const out = {};
  const hdr = req.headers.cookie;
  if (!hdr) return out;
  for (const part of hdr.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function hashToken(raw) {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function getSessionUser(req) {
  const cookies = parseCookies(req);
  const raw = cookies.tv3_sid;
  if (!raw || raw.length < 32) return null;
  const row = stmtFindSession.get(hashToken(raw), Date.now());
  if (!row) return null;
  return { id: row.user_id, provider: row.provider, nick: row.nick, avatarUrl: row.avatar_url || "", tokenHash: row.token_hash };
}

function createSessionCookie(userId, secure) {
  const raw = crypto.randomBytes(32).toString("base64url");
  const now = Date.now();
  stmtInsertSession.run(hashToken(raw), userId, now, now + SESSION_TTL_MS);
  const parts = [
    "tv3_sid=" + encodeURIComponent(raw),
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=" + Math.floor(SESSION_TTL_MS / 1000),
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

function clearSessionCookie(secure) {
  const parts = ["tv3_sid=", "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

function pickUniqueNick(suggested) {
  const base = (sanitizeNick(suggested) || "viewer").slice(0, 16);
  if (!stmtFindUserByNick.get(base.toLowerCase())) return base;
  for (let i = 2; i < 1000; i++) {
    const cand = (base.slice(0, 16) + i).slice(0, 20);
    if (!stmtFindUserByNick.get(cand.toLowerCase())) return cand;
  }
  return "user_" + crypto.randomBytes(3).toString("hex");
}

function upsertOAuthUser(provider, profile) {
  const now = Date.now();
  const existing = stmtFindUserByProvider.get(provider, profile.providerId);
  if (existing) {
    if (profile.avatarUrl && profile.avatarUrl !== existing.avatar_url) {
      stmtUpdateUserAvatar.run(profile.avatarUrl, now, existing.id);
    }
    return { id: existing.id, provider, nick: existing.nick, avatarUrl: profile.avatarUrl || existing.avatar_url };
  }
  const nick = pickUniqueNick(profile.suggestedNick);
  const info = stmtInsertUser.run(provider, profile.providerId, nick, nick.toLowerCase(), profile.avatarUrl || "", now, now);
  return { id: Number(info.lastInsertRowid), provider, nick, avatarUrl: profile.avatarUrl || "" };
}

// Load valid channel slugs + numbers
let validChannels = new Map(); // slug -> { slug, number, name }
let channelByNumber = new Map(); // number string -> slug
function loadChannels() {
  try {
    if (fs.existsSync(CHANNELS_JSON)) {
      const raw = JSON.parse(fs.readFileSync(CHANNELS_JSON, "utf8"));
      if (raw && Array.isArray(raw.channels)) {
        validChannels = new Map();
        channelByNumber = new Map();
        for (const c of raw.channels) {
          if (!c.slug) continue;
          validChannels.set(c.slug, { slug: c.slug, number: String(c.number || ""), name: c.name || c.slug });
          if (c.number != null) channelByNumber.set(String(parseInt(c.number, 10)), c.slug);
        }
      }
    }
  } catch (err) {
    console.warn("Could not load channels.json:", err.message);
  }
}
loadChannels();
// Reload when channels.json changes so new channels work without a restart.
fs.watchFile(CHANNELS_JSON, { interval: 10000 }, () => loadChannels());

function isValidChannel(slug) {
  if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) return false;
  if (validChannels.size > 0 && !validChannels.has(slug)) return false;
  return true;
}

function getCounts(channel) {
  const counts = {};
  for (const e of ALLOWED_EMOJIS) counts[e] = 0;
  let total = 0;
  for (const row of stmtGetCounts.all(channel)) {
    if (EMOJI_SET.has(row.emoji)) {
      counts[row.emoji] = row.count;
      total += row.count;
    }
  }
  return { channel, counts, total };
}

function getRecentChat(channel, limit = CHAT_HISTORY_LIMIT) {
  const rows = stmtRecentChat.all(channel, limit);
  rows.reverse();
  return rows.map((r) => ({
    id: r.id,
    channel: r.channel,
    nick: r.nick,
    verified: !!r.user_id,
    source: r.source,
    text: r.text,
    createdAt: r.created_at,
  }));
}

// ---------- Admin secret helper ----------
function loadAdminSecret() {
  if (process.env.TV_ADMIN_SECRET && process.env.TV_ADMIN_SECRET.trim().length >= 16) {
    return process.env.TV_ADMIN_SECRET.trim();
  }
  try {
    if (fs.existsSync(ADMIN_SECRET_FILE)) {
      const s = fs.readFileSync(ADMIN_SECRET_FILE, "utf8").trim();
      if (s.length >= 16) return s;
    }
  } catch {}
  return null;
}

function isAdminRequest(req) {
  const expected = loadAdminSecret();
  if (!expected) return false;
  let provided = "";
  const auth = req.headers["authorization"];
  if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
    provided = auth.slice(7).trim();
  } else if (typeof req.headers["x-admin-secret"] === "string") {
    provided = req.headers["x-admin-secret"].trim();
  }
  if (!provided) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// ---------- Anti-spam helpers ----------
function sanitizeNick(raw) {
  if (typeof raw !== "string") return null;
  const nick = raw.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 20);
  if (nick.length < 2) return null;
  return nick;
}

function sanitizeChatText(raw) {
  if (typeof raw !== "string") return "";
  let s = raw.replace(/[\r\n\t\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").trim();
  // Strip URLs / bare links to prevent spam
  s = s.replace(/\b(?:https?:\/\/|ftp:\/\/|www\.)\S+/gi, "[link removed]");
  s = s.replace(/\b[a-z0-9-]+\.(?:com|net|org|io|gg|tv|me|co|xyz|ru|cn|info|biz|top|click|link|site|online)\b(?:\/\S*)?/gi, "[link removed]");
  s = s.replace(/\s+/g, " ").trim();
  if (s.length > CHAT_MAX_LEN) s = s.slice(0, CHAT_MAX_LEN).trim();
  return s;
}

class RateLimiter {
  constructor() {
    this.buckets = new Map();
    setInterval(() => this.prune(), 60_000).unref();
  }
  check(key, limits) {
    const now = Date.now();
    let arr = this.buckets.get(key);
    if (!arr) { arr = []; this.buckets.set(key, arr); }
    const maxWin = Math.max(...limits.map((l) => l.windowMs));
    while (arr.length && now - arr[0] > maxWin) arr.shift();
    for (const { windowMs, max } of limits) {
      let count = 0;
      let oldestInWin = now;
      for (let i = arr.length - 1; i >= 0; i--) {
        if (now - arr[i] <= windowMs) {
          count++;
          oldestInWin = arr[i];
        } else break;
      }
      if (count >= max) {
        return { ok: false, retryAfterMs: Math.max(250, windowMs - (now - oldestInWin)) };
      }
    }
    arr.push(now);
    return { ok: true, retryAfterMs: 0 };
  }
  prune() {
    const now = Date.now();
    for (const [k, arr] of this.buckets) {
      while (arr.length && now - arr[0] > 120_000) arr.shift();
      if (!arr.length) this.buckets.delete(k);
    }
  }
}

const reactionLimiter = new RateLimiter();
const chatLimiter = new RateLimiter();
const lastMsgByClient = new Map(); // key -> { text, at }

const REACT_CLIENT_LIMITS = [
  { windowMs: 1000, max: 1 },
  { windowMs: 60_000, max: 20 },
];
const REACT_IP_LIMITS = [
  { windowMs: 2000, max: 3 },
  { windowMs: 60_000, max: 45 },
];
const CHAT_CLIENT_LIMITS = [
  { windowMs: 2000, max: 1 },
  { windowMs: 30_000, max: 8 },
  { windowMs: 60_000, max: 15 },
];
const CHAT_IP_LIMITS = [
  { windowMs: 2000, max: 2 },
  { windowMs: 30_000, max: 12 },
  { windowMs: 60_000, max: 24 },
];

function getClientIp(req) {
  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) return realIp.trim();
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) return xff.split(",")[0].trim();
  return req.socket.remoteAddress || "unknown";
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 8192) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

// ---------- WebSocket hub ----------
const channelSubs = new Map(); // slug -> Set<WebSocket>

function broadcastChannel(slug, payload) {
  const set = channelSubs.get(slug);
  if (!set || !set.size) return;
  const msg = JSON.stringify(payload);
  for (const ws of set) {
    if (ws.readyState === 1) {
      try { ws.send(msg); } catch {}
    }
  }
}

function broadcastViewers(slug) {
  if (!slug) return;
  const count = channelSubs.has(slug) ? channelSubs.get(slug).size : 0;
  broadcastChannel(slug, { type: "viewers", channel: slug, count });
}

function subscribeWs(ws, slug) {
  const prev = ws.channel;
  if (prev && channelSubs.has(prev)) {
    channelSubs.get(prev).delete(ws);
    if (channelSubs.get(prev).size === 0) channelSubs.delete(prev);
    if (prev !== slug) broadcastViewers(prev);
  }
  ws.channel = slug;
  if (!slug) return;
  if (!channelSubs.has(slug)) channelSubs.set(slug, new Set());
  channelSubs.get(slug).add(ws);
  broadcastViewers(slug);
}

// ---------- Optional Rizon IRC relay (DISABLED unless IRC_RELAY_ENABLED=1) ----------
const ircRelay = new IrcRelay({
  enabled: process.env.IRC_RELAY_ENABLED === "1",
  host: process.env.IRC_SERVER || "irc.rizon.net",
  port: process.env.IRC_PORT || "6697",
  useTls: process.env.IRC_TLS !== "0",
  nick: process.env.IRC_NICK || "tv3nd3r-relay",
  channel: process.env.IRC_CHANNEL || "#3nd3rtv",
  nickservPass: process.env.IRC_NICKSERV_PASS || "",
  onMessage: ({ nick, text }) => {
    // Route messages prefixed with "#50 ..." or "[50] ..." to that channel, otherwise ignore unless default set
    const m = /^(?:\[?ch\s*(\d{1,3})\]?|#(\d{1,3}))\s+(.+)$/i.exec(text.trim());
    let slug = null;
    let body = text;
    if (m) {
      const num = String(parseInt(m[1] || m[2], 10));
      slug = channelByNumber.get(num) || null;
      body = m[3];
    }
    if (!slug) return;
    const clean = sanitizeChatText(body);
    const cleanNick = sanitizeNick(nick) || "irc";
    if (!clean) return;
    const now = Date.now();
    const res = stmtInsertChat.run(slug, cleanNick, null, "irc", clean, "irc", now);
    broadcastChannel(slug, {
      type: "chat_msg",
      message: {
        id: Number(res.lastInsertRowid),
        channel: slug,
        nick: cleanNick,
        source: "irc",
        text: clean,
        createdAt: now,
      },
    });
  },
});
ircRelay.start();

// ---------- HTTP server ----------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
    const p = url.pathname;

    if (req.method === "GET" && p === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        phase: 3,
        oauthProviders: listConfiguredProviders().map((x) => x.id),
        uptime: Math.floor(process.uptime()),
        channels: validChannels.size,
        ircRelayEnabled: ircRelay.enabled,
      });
    }

    // ---------- Phase 3: Optional OAuth & account sync ----------
    const isSecure = req.headers["x-forwarded-proto"] === "https" || (process.env.PUBLIC_ORIGIN || "").startsWith("https://");

    if (req.method === "GET" && p === "/api/me") {
      const user = getSessionUser(req);
      const favorites = user ? stmtGetUserFavs.all(user.id).map((r) => r.channel) : [];
      return sendJson(res, 200, {
        providers: listConfiguredProviders(),
        user: user ? { id: user.id, provider: user.provider, nick: user.nick, avatarUrl: user.avatarUrl } : null,
        favorites,
      });
    }

    if (req.method === "PUT" && p === "/api/me/favorites") {
      const user = getSessionUser(req);
      if (!user) return sendJson(res, 401, { error: "Sign in required" });
      let body;
      try { body = await readJsonBody(req, 16384); } catch (err) { return sendJson(res, 400, { error: err.message }); }
      const list = Array.isArray(body.favorites) ? body.favorites : [];
      const clean = [];
      const seen = new Set();
      for (const s of list) {
        const slug = typeof s === "string" ? s.trim().toLowerCase() : "";
        if (isValidChannel(slug) && !seen.has(slug)) { seen.add(slug); clean.push(slug); }
      }
      const now = Date.now();
      stmtClearUserFavs.run(user.id);
      for (const slug of clean) stmtInsertUserFav.run(user.id, slug, now);
      return sendJson(res, 200, { ok: true, favorites: clean });
    }

    if (req.method === "POST" && p === "/api/me/nick") {
      const user = getSessionUser(req);
      if (!user) return sendJson(res, 401, { error: "Sign in required" });
      let body;
      try { body = await readJsonBody(req, 2048); } catch (err) { return sendJson(res, 400, { error: err.message }); }
      const nick = sanitizeNick(body.nick);
      if (!nick) return sendJson(res, 400, { error: "Nick must be 2-20 letters, numbers, _ or -." });
      const taken = stmtFindUserByNick.get(nick.toLowerCase());
      if (taken && taken.id !== user.id) return sendJson(res, 409, { error: "That nick is already reserved." });
      stmtUpdateUserNick.run(nick, nick.toLowerCase(), Date.now(), user.id);
      return sendJson(res, 200, { ok: true, nick });
    }

    if (req.method === "POST" && p === "/api/auth/logout") {
      const user = getSessionUser(req);
      if (user) stmtDeleteSession.run(user.tokenHash);
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Set-Cookie": clearSessionCookie(isSecure),
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    const authStartMatch = req.method === "GET" && /^\/api\/auth\/(github|discord|google)$/.exec(p);
    if (authStartMatch) {
      const cfg = getProviderConfig(authStartMatch[1]);
      if (!cfg) return sendJson(res, 404, { error: "Provider not configured" });
      const ret = url.searchParams.get("returnTo") || "/";
      const safeReturn = /^\/[a-zA-Z0-9_\/-]*$/.test(ret) ? ret : "/";
      const state = crypto.randomBytes(24).toString("base64url");
      oauthStates.set(state, { provider: cfg.name, returnTo: safeReturn, exp: Date.now() + 600_000 });
      const stateCookie = ["tv3_ost=" + encodeURIComponent(state), "Path=/api/auth/", "HttpOnly", "SameSite=Lax", "Max-Age=600", ...(isSecure ? ["Secure"] : [])].join("; ");
      res.writeHead(302, { Location: buildAuthorizeUrl(cfg, state), "Set-Cookie": stateCookie, "Cache-Control": "no-store" });
      res.end();
      return;
    }

    const authCbMatch = req.method === "GET" && /^\/api\/auth\/(github|discord|google)\/callback$/.exec(p);
    if (authCbMatch) {
      const provider = authCbMatch[1];
      const cfg = getProviderConfig(provider);
      if (!cfg) return sendJson(res, 404, { error: "Provider not configured" });
      const state = url.searchParams.get("state") || "";
      const code = url.searchParams.get("code") || "";
      const cookies = parseCookies(req);
      const entry = oauthStates.get(state);
      oauthStates.delete(state);
      if (!entry || entry.provider !== provider || entry.exp < Date.now() || cookies.tv3_ost !== state || !code) {
        res.writeHead(302, { Location: "/?auth_error=invalid_state" });
        res.end();
        return;
      }
      try {
        const profile = await exchangeCodeForProfile(cfg, code);
        const user = upsertOAuthUser(provider, profile);
        const sessCookie = createSessionCookie(user.id, isSecure);
        const clearSt = ["tv3_ost=", "Path=/api/auth/", "HttpOnly", "SameSite=Lax", "Max-Age=0", ...(isSecure ? ["Secure"] : [])].join("; ");
        res.writeHead(302, { Location: entry.returnTo || "/", "Set-Cookie": [sessCookie, clearSt], "Cache-Control": "no-store" });
        res.end();
      } catch (err) {
        console.warn("OAuth callback error (" + provider + "):", err.message);
        res.writeHead(302, { Location: "/?auth_error=oauth_failed" });
        res.end();
      }
      return;
    }

    if (req.method === "GET" && p === "/api/reactions") {
      const ch = (url.searchParams.get("ch") || "").trim().toLowerCase();
      if (!isValidChannel(ch)) return sendJson(res, 400, { error: "Invalid channel" });
      return sendJson(res, 200, getCounts(ch));
    }

    if (req.method === "POST" && p === "/api/reactions") {
      let body;
      try { body = await readJsonBody(req, 4096); } catch (err) { return sendJson(res, 400, { error: err.message }); }
      const ch = typeof body.channel === "string" ? body.channel.trim().toLowerCase() : "";
      const emoji = typeof body.emoji === "string" ? body.emoji.trim() : "";
      const clientId = typeof body.clientId === "string" && /^[a-zA-Z0-9_-]{8,64}$/.test(body.clientId) ? body.clientId : "";
      if (!isValidChannel(ch)) return sendJson(res, 400, { error: "Invalid channel" });
      if (!EMOJI_SET.has(emoji)) return sendJson(res, 400, { error: "Invalid emoji" });

      const ip = getClientIp(req);
      const ipCheck = reactionLimiter.check("ip:" + ip, REACT_IP_LIMITS);
      if (!ipCheck.ok) return sendJson(res, 429, { error: "Too many reactions", retryAfterMs: ipCheck.retryAfterMs });
      if (clientId) {
        const cidCheck = reactionLimiter.check("cid:" + clientId, REACT_CLIENT_LIMITS);
        if (!cidCheck.ok) return sendJson(res, 429, { error: "Slow down a bit", retryAfterMs: cidCheck.retryAfterMs });
      }

      stmtIncReaction.run(ch, emoji, Date.now());
      const data = getCounts(ch);
      broadcastChannel(ch, {
        type: "reaction",
        channel: ch,
        emoji,
        counts: data.counts,
        total: data.total,
        sender: clientId || null,
      });
      return sendJson(res, 200, { ok: true, emoji, ...data });
    }

    if (req.method === "GET" && p === "/api/chat") {
      const ch = (url.searchParams.get("ch") || "").trim().toLowerCase();
      if (!isValidChannel(ch)) return sendJson(res, 400, { error: "Invalid channel" });
      return sendJson(res, 200, {
        channel: ch,
        messages: getRecentChat(ch),
        viewers: channelSubs.has(ch) ? channelSubs.get(ch).size : 0,
      });
    }

    // ---------- Admin moderation endpoints (shared secret file on boston) ----------
    if (p.startsWith("/api/admin/")) {
      if (!isAdminRequest(req)) return sendJson(res, 403, { error: "Forbidden" });

      if (req.method === "GET" && p === "/api/admin/bans") {
        return sendJson(res, 200, { bans: stmtListBans.all(Date.now()) });
      }

      if (req.method === "GET" && p === "/api/admin/messages") {
        const ch = (url.searchParams.get("ch") || "").trim().toLowerCase();
        const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));
        if (!isValidChannel(ch)) return sendJson(res, 400, { error: "Invalid channel" });
        return sendJson(res, 200, { channel: ch, messages: stmtAdminChat.all(ch, limit) });
      }

      if (req.method === "POST" && p === "/api/admin/ban") {
        let body;
        try { body = await readJsonBody(req, 4096); } catch (err) { return sendJson(res, 400, { error: err.message }); }
        const kind = body.kind === "ip" || body.kind === "nick" ? body.kind : "";
        let value = typeof body.value === "string" ? body.value.trim() : "";
        if (kind === "nick") value = value.toLowerCase();
        if (!kind || !value || value.length > 100) return sendJson(res, 400, { error: "Provide kind ('ip'|'nick') and value" });
        const reason = typeof body.reason === "string" ? body.reason.slice(0, 200) : "";
        const durationSec = typeof body.durationSec === "number" && body.durationSec > 0 ? body.durationSec : null;
        const now = Date.now();
        const expiresAt = durationSec ? now + durationSec * 1000 : null;
        const info = stmtInsertBan.run(kind, value, reason, now, expiresAt);
        // Kick active matching sockets
        for (const ws of wss.clients) {
          if ((kind === "ip" && ws.clientIp === value) || (kind === "nick" && ws.nick && ws.nick.toLowerCase() === value)) {
            try {
              ws.send(JSON.stringify({ type: "chat_error", error: "You have been banned from chat." }));
              ws.close(4003, "Banned");
            } catch {}
          }
        }
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid), kind, value, reason, expiresAt });
      }

      if (req.method === "POST" && p === "/api/admin/unban") {
        let body;
        try { body = await readJsonBody(req, 4096); } catch (err) { return sendJson(res, 400, { error: err.message }); }
        if (typeof body.id === "number") {
          const info = stmtDeleteBanById.run(body.id);
          return sendJson(res, 200, { ok: true, removed: info.changes });
        }
        const kind = body.kind === "ip" || body.kind === "nick" ? body.kind : "";
        let value = typeof body.value === "string" ? body.value.trim() : "";
        if (kind === "nick") value = value.toLowerCase();
        if (!kind || !value) return sendJson(res, 400, { error: "Provide id or kind + value" });
        const info = stmtDeleteBanByKV.run(kind, value);
        return sendJson(res, 200, { ok: true, removed: info.changes });
      }

      if (req.method === "POST" && p === "/api/admin/delete") {
        let body;
        try { body = await readJsonBody(req, 4096); } catch (err) { return sendJson(res, 400, { error: err.message }); }
        const id = parseInt(body.id, 10);
        if (!Number.isFinite(id) || id <= 0) return sendJson(res, 400, { error: "Invalid message id" });
        const existing = stmtGetChatById.get(id);
        if (!existing) return sendJson(res, 404, { error: "Message not found" });
        stmtDeleteChat.run(id);
        broadcastChannel(existing.channel, { type: "chat_delete", channel: existing.channel, id });
        return sendJson(res, 200, { ok: true, id, channel: existing.channel });
      }

      return sendJson(res, 404, { error: "Unknown admin endpoint" });
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    console.error("HTTP error:", err);
    sendJson(res, 500, { error: "Internal server error" });
  }
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
  if (url.pathname === "/ws" || url.pathname === "/ws/") {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  } else {
    socket.destroy();
  }
});

wss.on("connection", (ws, req) => {
  ws.isAlive = true;
  ws.channel = null;
  ws.nick = null;
  ws.clientIp = getClientIp(req);
  ws.user = getSessionUser(req);
  ws.on("pong", () => { ws.isAlive = true; });
  ws.on("message", (raw) => {
    let msg;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "subscribe") {
      const ch = typeof msg.channel === "string" ? msg.channel.trim().toLowerCase() : "";
      if (isValidChannel(ch)) {
        subscribeWs(ws, ch);
        ws.send(JSON.stringify({ type: "counts", ...getCounts(ch) }));
        ws.send(JSON.stringify({ type: "chat_history", channel: ch, messages: getRecentChat(ch) }));
      }
      return;
    }

    if (msg.type === "chat_send") {
      const ch = typeof msg.channel === "string" ? msg.channel.trim().toLowerCase() : (ws.channel || "");
      if (!isValidChannel(ch)) {
        ws.send(JSON.stringify({ type: "chat_error", error: "Invalid channel." }));
        return;
      }
      let nick;
      let userId = null;
      if (ws.user) {
        const fresh = stmtFindUserByNick.get(ws.user.nick.toLowerCase());
        nick = fresh ? fresh.nick : ws.user.nick;
        userId = ws.user.id;
      } else {
        nick = sanitizeNick(msg.nick);
        if (!nick) {
          ws.send(JSON.stringify({ type: "chat_error", error: "Pick a nick (2-20 letters, numbers, _ or -)." }));
          return;
        }
        const reserved = stmtFindUserByNick.get(nick.toLowerCase());
        if (reserved) {
          ws.send(JSON.stringify({ type: "chat_error", error: "That nick is reserved by a signed-in user. Pick another nick or sign in." }));
          return;
        }
      }
      ws.nick = nick;

      const now = Date.now();
      const ban = stmtCheckBan.get(ws.clientIp, nick.toLowerCase(), now);
      if (ban) {
        ws.send(JSON.stringify({ type: "chat_error", error: "You are banned from chat" + (ban.reason ? ": " + ban.reason : ".") }));
        return;
      }

      const text = sanitizeChatText(msg.text);
      if (!text) {
        ws.send(JSON.stringify({ type: "chat_error", error: "Message cannot be empty." }));
        return;
      }

      const clientId = typeof msg.clientId === "string" && /^[a-zA-Z0-9_-]{8,64}$/.test(msg.clientId) ? msg.clientId : ws.clientIp;
      const ipCheck = chatLimiter.check("ip:" + ws.clientIp, CHAT_IP_LIMITS);
      if (!ipCheck.ok) {
        ws.send(JSON.stringify({ type: "chat_error", error: "Slow down a bit before sending another message.", retryAfterMs: ipCheck.retryAfterMs }));
        return;
      }
      const cidCheck = chatLimiter.check("cid:" + clientId, CHAT_CLIENT_LIMITS);
      if (!cidCheck.ok) {
        ws.send(JSON.stringify({ type: "chat_error", error: "Slow down a bit before sending another message.", retryAfterMs: cidCheck.retryAfterMs }));
        return;
      }

      const prev = lastMsgByClient.get(clientId);
      if (prev && prev.text.toLowerCase() === text.toLowerCase() && now - prev.at < 10_000) {
        ws.send(JSON.stringify({ type: "chat_error", error: "Please don't repeat the same message." }));
        return;
      }
      lastMsgByClient.set(clientId, { text, at: now });
      if (lastMsgByClient.size > 5000) lastMsgByClient.clear();

      const info = stmtInsertChat.run(ch, nick, userId, "web", text, ws.clientIp, now);
      const chatMsg = {
        id: Number(info.lastInsertRowid),
        channel: ch,
        nick,
        verified: !!userId,
        source: "web",
        text,
        createdAt: now,
      };
      broadcastChannel(ch, { type: "chat_msg", message: chatMsg });

      // Forward to IRC only if explicitly enabled
      const chMeta = validChannels.get(ch);
      ircRelay.sendFromWeb(chMeta ? "CH " + chMeta.number : ch, nick, text);
    }
  });
  ws.on("close", () => subscribeWs(ws, null));
  ws.on("error", () => subscribeWs(ws, null));
});

const pingTimer = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch {}
  }
}, 30_000);
pingTimer.unref();

server.listen(PORT, HOST, () => {
  console.log(`3nd3r-tv-api listening on http://${HOST}:${PORT} (db: ${DB_PATH}, channels: ${validChannels.size})`);
});

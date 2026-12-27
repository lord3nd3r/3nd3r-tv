/* 3nd3r TV backend API & WebSocket server (Node 22+ with built-in node:sqlite + ws) */
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { WebSocketServer } = require("ws");
const { IrcRelay } = require("./irc-relay");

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
  SELECT id, channel, nick, source, text, created_at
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
        phase: 2,
        uptime: Math.floor(process.uptime()),
        channels: validChannels.size,
        ircRelayEnabled: ircRelay.enabled,
      });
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
      const nick = sanitizeNick(msg.nick);
      if (!nick) {
        ws.send(JSON.stringify({ type: "chat_error", error: "Pick a nick (2-20 letters, numbers, _ or -)." }));
        return;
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

      const info = stmtInsertChat.run(ch, nick, null, "web", text, ws.clientIp, now);
      const chatMsg = {
        id: Number(info.lastInsertRowid),
        channel: ch,
        nick,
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

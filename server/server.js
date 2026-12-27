/* 3nd3r TV backend API & WebSocket server (Node 22+ with built-in node:sqlite + ws) */
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { WebSocketServer } = require("ws");

const PORT = parseInt(process.env.PORT || "8790", 10);
const HOST = process.env.HOST || "127.0.0.1";
const DB_PATH = process.env.TV_DB_PATH || path.join(__dirname, "data", "tv.db");
const CHANNELS_JSON = process.env.TV_CHANNELS_JSON || path.join(__dirname, "..", "site", "channels.json");

const ALLOWED_EMOJIS = ["🔥", "😂", "❤️", "😮", "👍", "💀"];
const EMOJI_SET = new Set(ALLOWED_EMOJIS);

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
`);

const stmtGetCounts = db.prepare("SELECT emoji, count FROM reaction_counts WHERE channel = ?");
const stmtIncReaction = db.prepare(`
  INSERT INTO reaction_counts (channel, emoji, count, updated_at)
  VALUES (?, ?, 1, ?)
  ON CONFLICT(channel, emoji) DO UPDATE SET count = count + 1, updated_at = excluded.updated_at
`);

// Load valid channel slugs (optional extra check; always allow safe slug regex as fallback)
let validChannels = new Set();
function loadChannels() {
  try {
    if (fs.existsSync(CHANNELS_JSON)) {
      const raw = JSON.parse(fs.readFileSync(CHANNELS_JSON, "utf8"));
      if (raw && Array.isArray(raw.channels)) {
        validChannels = new Set(raw.channels.map((c) => c.slug).filter(Boolean));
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

// ---------- Rate limiter (sliding window, per-IP and per-clientId) ----------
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
        return { ok: false, retryAfterMs: Math.max(200, windowMs - (now - oldestInWin)) };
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
const CLIENT_LIMITS = [
  { windowMs: 1000, max: 1 },
  { windowMs: 60_000, max: 20 },
];
const IP_LIMITS = [
  { windowMs: 2000, max: 3 },
  { windowMs: 60_000, max: 45 },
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

function subscribeWs(ws, slug) {
  if (ws.channel && channelSubs.has(ws.channel)) {
    channelSubs.get(ws.channel).delete(ws);
    if (channelSubs.get(ws.channel).size === 0) channelSubs.delete(ws.channel);
  }
  ws.channel = slug;
  if (!slug) return;
  if (!channelSubs.has(slug)) channelSubs.set(slug, new Set());
  channelSubs.get(slug).add(ws);
}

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

// ---------- HTTP server ----------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
    const p = url.pathname;

    if (req.method === "GET" && p === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        phase: 1,
        uptime: Math.floor(process.uptime()),
        channels: validChannels.size,
      });
    }

    if (req.method === "GET" && p === "/api/reactions") {
      const ch = (url.searchParams.get("ch") || "").trim().toLowerCase();
      if (!isValidChannel(ch)) return sendJson(res, 400, { error: "Invalid channel" });
      return sendJson(res, 200, getCounts(ch));
    }

    if (req.method === "POST" && p === "/api/reactions") {
      let body;
      try {
        body = await readJsonBody(req, 4096);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
      const ch = typeof body.channel === "string" ? body.channel.trim().toLowerCase() : "";
      const emoji = typeof body.emoji === "string" ? body.emoji.trim() : "";
      const clientId = typeof body.clientId === "string" && /^[a-zA-Z0-9_-]{8,64}$/.test(body.clientId)
        ? body.clientId
        : "";
      if (!isValidChannel(ch)) return sendJson(res, 400, { error: "Invalid channel" });
      if (!EMOJI_SET.has(emoji)) return sendJson(res, 400, { error: "Invalid emoji" });

      const ip = getClientIp(req);
      const ipCheck = reactionLimiter.check("ip:" + ip, IP_LIMITS);
      if (!ipCheck.ok) {
        return sendJson(res, 429, { error: "Too many reactions", retryAfterMs: ipCheck.retryAfterMs });
      }
      if (clientId) {
        const cidCheck = reactionLimiter.check("cid:" + clientId, CLIENT_LIMITS);
        if (!cidCheck.ok) {
          return sendJson(res, 429, { error: "Slow down a bit", retryAfterMs: cidCheck.retryAfterMs });
        }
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
        const data = getCounts(ch);
        ws.send(JSON.stringify({ type: "counts", ...data }));
      }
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

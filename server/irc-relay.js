/* Optional single-connection IRC relay for 3nd3r TV (Rizon #3nd3rtv).
 * DISABLED by default: only connects when IRC_RELAY_ENABLED=1 is explicitly set.
 * Uses ONE shared connection (never per-user clones) and rate-limits outbound PRIVMSG.
 */
"use strict";

const net = require("node:net");
const tls = require("node:tls");

class IrcRelay {
  constructor(opts) {
    this.enabled = opts.enabled === true;
    this.host = opts.host || "irc.rizon.net";
    this.port = parseInt(opts.port || "6697", 10);
    this.useTls = opts.useTls !== false;
    this.nick = (opts.nick || "tv3nd3r-relay").replace(/[^a-zA-Z0-9_\-\[\]]/g, "").slice(0, 16) || "tv3nd3r-relay";
    this.channel = opts.channel || "#3nd3rtv";
    this.nickservPass = opts.nickservPass || "";
    this.onMessage = typeof opts.onMessage === "function" ? opts.onMessage : () => {};

    this.sock = null;
    this.connected = false;
    this.joined = false;
    this.buf = "";
    this.queue = [];
    this.drainTimer = null;
    this.reconnectTimer = null;
  }

  start() {
    if (!this.enabled) {
      console.log("IRC relay: disabled (set IRC_RELAY_ENABLED=1 in /etc/3nd3r-tv/env to enable)");
      return;
    }
    this._connect();
  }

  stop() {
    clearTimeout(this.reconnectTimer);
    clearInterval(this.drainTimer);
    if (this.sock) {
      try { this.sock.end("QUIT :3nd3r TV shutting down\r\n"); } catch {}
      try { this.sock.destroy(); } catch {}
      this.sock = null;
    }
    this.connected = false;
    this.joined = false;
  }

  sendFromWeb(channelLabel, nick, text) {
    if (!this.enabled || !this.joined) return;
    const clean = String(text).replace(/[\r\n\x00-\x1f]/g, " ").trim().slice(0, 220);
    if (!clean) return;
    const line = `PRIVMSG ${this.channel} :[${channelLabel}] <${nick}> ${clean}`;
    if (this.queue.length >= 20) this.queue.shift();
    this.queue.push(line);
  }

  _writeRaw(line) {
    if (!this.sock || this.sock.destroyed) return;
    try { this.sock.write(line.replace(/[\r\n]/g, "") + "\r\n"); } catch {}
  }

  _connect() {
    if (!this.enabled) return;
    const connectFn = this.useTls ? tls.connect : net.connect;
    const sock = connectFn({ host: this.host, port: this.port, servername: this.host }, () => {
      this.connected = true;
      this._writeRaw(`NICK ${this.nick}`);
      this._writeRaw(`USER tv3nd3r 0 * :3nd3r TV Web Chat Relay`);
    });
    this.sock = sock;
    sock.setEncoding("utf8");
    sock.on("data", (chunk) => {
      this.buf += chunk;
      let idx;
      while ((idx = this.buf.indexOf("\n")) >= 0) {
        const line = this.buf.slice(0, idx).replace(/\r$/, "");
        this.buf = this.buf.slice(idx + 1);
        this._handleLine(line);
      }
    });
    const onDown = () => {
      this.connected = false;
      this.joined = false;
      clearInterval(this.drainTimer);
      this.drainTimer = null;
      if (this.enabled) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => this._connect(), 15_000);
        this.reconnectTimer.unref();
      }
    };
    sock.on("close", onDown);
    sock.on("error", (err) => { console.warn("IRC relay error:", err.message); });
  }

  _handleLine(line) {
    if (!line) return;
    if (line.startsWith("PING ")) {
      this._writeRaw("PONG " + line.slice(5));
      return;
    }
    const m = /^:([^!\s]+)!\S+\s+(\S+)\s+(.*)$/.exec(line);
    if (!m) return;
    const [, sender, cmd, rest] = m;
    if (cmd === "001") {
      if (this.nickservPass) this._writeRaw(`PRIVMSG NickServ :IDENTIFY ${this.nickservPass}`);
      this._writeRaw(`JOIN ${this.channel}`);
      this.joined = true;
      if (!this.drainTimer) {
        this.drainTimer = setInterval(() => {
          if (this.joined && this.queue.length) this._writeRaw(this.queue.shift());
        }, 1500);
        this.drainTimer.unref();
      }
      return;
    }
    if (cmd === "PRIVMSG") {
      const pm = /^(\S+)\s+:(.*)$/.exec(rest);
      if (!pm) return;
      const [, target, text] = pm;
      if (target.toLowerCase() !== this.channel.toLowerCase()) return;
      if (sender.toLowerCase() === this.nick.toLowerCase()) return;
      this.onMessage({ nick: sender, text });
    }
  }
}

module.exports = { IrcRelay };

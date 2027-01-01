/* 3nd3r TV front end. Static site: everything is computed from channels.json and the wall clock. */
(() => {
  "use strict";

  const ARCHIVE = "https://archive.org/download/";
  const SLOT = 30 * 60;            // guide column = 30 minutes
  const GUIDE_HOURS = 12;
  const PX_PER_SEC = () => slotW() / SLOT;
  const OSD_MS = 5000;
  const STALL_MS = 15000;
  const LOAD_STALL_MS = 60000;     // still opening or buffering a file: archive.org can be slow
  const OPEN_STALL_MS = 90000;     // no metadata at all yet
  const STATIC_MS = 900;

  const $ = (id) => document.getElementById(id);
  const video = $("video");
  const screen = $("screen");

  let data = null;
  let channels = [];
  let epoch = 0;
  let cur = -1;              // index into channels
  let lastCh = -1;
  let tuned = false;
  let loadedKey = null;      // program key currently loaded in <video>
  let skip = null;           // { ch, failedIdx, playIdx, until } local skip after an error
  let tuneTimer = null;
  let osdTimer = null;
  let entryBuf = "";
  let entryTimer = null;
  let lastProgress = { t: 0, at: Date.now() };
  let loadStartedAt = Date.now();  // when the current file was assigned to <video>
  let playedSinceLoad = false;     // has currentTime advanced since this file was loaded?
  let guideStart = 0;
  let wantSound = false;
  try { wantSound = localStorage.getItem("3nd3r-tv-sound") === "1"; } catch (e) {}

  // ---------- Phase 1: Favorites, Continue Watching, Reactions ----------
  const FAVS_KEY = "3nd3r-tv-favs";
  const LAST_KEY = "3nd3r-tv-last";
  const CID_KEY = "3nd3r-tv-cid";
  const NICK_KEY = "3nd3r-tv-nick";
  const EMOJIS = ["🔥", "😂", "❤️", "😮", "👍", "💀"];
  let favs = new Set();
  try {
    const raw = JSON.parse(localStorage.getItem(FAVS_KEY) || "[]");
    if (Array.isArray(raw)) favs = new Set(raw.filter((x) => typeof x === "string"));
  } catch (e) {}

  let clientId = "";
  try {
    clientId = localStorage.getItem(CID_KEY) || "";
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(clientId)) {
      clientId = "c_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      localStorage.setItem(CID_KEY, clientId);
    }
  } catch (e) {
    clientId = "c_" + Math.random().toString(36).slice(2, 10);
  }

  // ---------- Phase 3: Optional OAuth state & favorite sync ----------
  let authProviders = [];
  let authUser = null;

  function saveFavs() {
    const arr = Array.from(favs);
    try { localStorage.setItem(FAVS_KEY, JSON.stringify(arr)); } catch (e) {}
    if (authUser) {
      fetch("/api/me/favorites", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favorites: arr }),
      }).catch(() => {});
    }
  }

  function updateAuthUI() {
    const showBtn = authProviders.length > 0 || !!authUser;
    const label = authUser ? "✓ " + authUser.nick : "Sign in";
    for (const id of ["landingAuthBtn", "guideAuthBtn", "chatAuthBtn"]) {
      const b = $(id);
      if (!b) continue;
      b.hidden = !showBtn;
      b.textContent = label;
      b.classList.toggle("signed-in", !!authUser);
    }
    if (authUser) {
      chatNick = authUser.nick;
      updateChatHeader();
    }
  }

  function openAuthModal() {
    if (!authProviders.length && !authUser) return;
    const modal = $("authModal");
    const provBox = $("authProviders");
    const acctBox = $("authAccount");
    const msgEl = $("authMsg");
    if (msgEl) msgEl.hidden = true;
    if (authUser) {
      $("authTitle").textContent = "ACCOUNT";
      $("authSub").textContent = "Your favorites sync across devices and your chat nick is reserved.";
      provBox.hidden = true;
      acctBox.hidden = false;
      $("authUserBadge").textContent = "Signed in as " + authUser.nick + " (" + authUser.provider + ")";
      $("authNickInput").value = authUser.nick;
    } else {
      $("authTitle").textContent = "SIGN IN (OPTIONAL)";
      $("authSub").textContent = "Everything on 3nd3r TV works without an account. Signing in syncs your favorites across devices and reserves your chat nick.";
      acctBox.hidden = true;
      provBox.hidden = false;
      const ret = encodeURIComponent(location.pathname || "/");
      provBox.innerHTML = authProviders.map((pr) =>
        '<a class="auth-prov-link" href="/api/auth/' + esc(pr.id) + '?returnTo=' + ret + '">Continue with ' + esc(pr.label) + "</a>"
      ).join("");
    }
    modal.hidden = false;
  }
  function closeAuthModal() { const m = $("authModal"); if (m) m.hidden = true; }

  function loadAuthState() {
    fetch("/api/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        authProviders = Array.isArray(d.providers) ? d.providers : [];
        authUser = d.user || null;
        if (authUser && Array.isArray(d.favorites)) {
          let changed = false;
          for (const slug of d.favorites) {
            if (!favs.has(slug)) { favs.add(slug); changed = true; }
          }
          const merged = Array.from(favs);
          try { localStorage.setItem(FAVS_KEY, JSON.stringify(merged)); } catch (e) {}
          if (merged.length !== d.favorites.length) {
            fetch("/api/me/favorites", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ favorites: merged }),
            }).catch(() => {});
          }
          if (changed) {
            syncFavUI();
            if (guideOpen()) renderGuide();
            if (window._renderLandingChannels) window._renderLandingChannels();
          }
        }
        updateAuthUI();
      })
      .catch(() => {});
  }
  function isFav(slug) { return favs.has(slug); }
  function toggleFav(slug) {
    if (!slug) return;
    if (favs.has(slug)) favs.delete(slug); else favs.add(slug);
    saveFavs();
    syncFavUI();
    if (guideOpen()) renderGuide();
    if (window._renderLandingChannels) window._renderLandingChannels();
  }
  function syncFavUI() {
    const ch = cur >= 0 ? channels[cur] : null;
    const active = !!(ch && isFav(ch.slug));
    for (const id of ["favCtlBtn", "detFavBtn"]) {
      const btn = $(id);
      if (!btn) continue;
      btn.classList.toggle("fav-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.innerHTML = active ? "&#9733;" : "&#9734;";
      btn.title = active ? "Remove from favorites (S)" : "Favorite channel (S)";
    }
    document.querySelectorAll(".g-star[data-slug]").forEach((btn) => {
      const on = isFav(btn.dataset.slug);
      btn.classList.toggle("fav-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.innerHTML = on ? "&#9733;" : "&#9734;";
    });
  }

  function saveLastWatched(ch) {
    if (!ch) return;
    try {
      localStorage.setItem(LAST_KEY, JSON.stringify({ slug: ch.slug, number: ch.number, name: ch.name, at: Date.now() }));
    } catch (e) {}
  }
  function loadLastWatched() {
    try {
      const obj = JSON.parse(localStorage.getItem(LAST_KEY) || "null");
      if (obj && typeof obj.slug === "string") return obj;
    } catch (e) {}
    return null;
  }
  function renderResumePrompt() {
    const box = $("resumeBox");
    if (!box) return;
    const last = loadLastWatched();
    if (!last) { box.hidden = true; return; }
    const idx = channels.findIndex((c) => c.slug === last.slug);
    if (idx < 0) { box.hidden = true; return; }
    const ch = channels[idx];
    const np = isLive(ch) ? { title: liveTitle(ch) } : locate(ch, nowSec()).program;
    box.hidden = false;
    box.innerHTML = '<button type="button" class="resume-btn" id="resumeBtn">' +
      '<img src="' + bugUrl(ch) + '" alt="" onerror="this.src=\'/bugs/default.svg\'">' +
      '<div class="resume-meta">' +
      '<div class="resume-lbl">&#9654; Continue Watching</div>' +
      '<div class="resume-ch">CH ' + esc(ch.number) + " &middot; " + esc(ch.name) + "</div>" +
      '<div class="resume-now">On now: ' + esc(np.title) + "</div>" +
      "</div></button>";
    $("resumeBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      tune(idx, { force: true });
      setMuted(true);
    });
  }

  // ---------- Phase 2: Live Channel Chat ----------
  let chatNick = "";
  let chatMsgs = [];
  let chatViewers = 1;
  let chatErrTimer = null;
  try {
    const saved = (localStorage.getItem(NICK_KEY) || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 20);
    if (saved.length >= 2) chatNick = saved;
  } catch (e) {}

  function chatOpen() { const el = $("chat"); return !!(el && !el.hidden); }
  function nickColor(nick) {
    const palette = ["#ffd166", "#3fe0c5", "#ff7eb6", "#8ecae6", "#c792ea", "#a8e6cf", "#ffb703", "#90e0ef"];
    let h = 0;
    for (let i = 0; i < nick.length; i++) h = (h * 31 + nick.charCodeAt(i)) | 0;
    return palette[Math.abs(h) % palette.length];
  }
  function updateChatHeader() {
    const ch = cur >= 0 ? channels[cur] : null;
    if (ch) {
      $("chatCh").textContent = "CH " + ch.number;
      $("chatName").textContent = ch.name;
      $("chatInput").placeholder = "Chat on CH " + ch.number + "...";
    }
    $("chatViewers").textContent = "● " + Math.max(1, chatViewers);
    $("chatNickBtn").textContent = chatNick || "Set nick";
  }
  function showChatError(msg) {
    const el = $("chatErr");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(chatErrTimer);
    chatErrTimer = setTimeout(() => { el.hidden = true; }, 4000);
  }
  function renderChatMessages(scrollBottom) {
    const box = $("chatMessages");
    if (!box) return;
    const nearBottom = scrollBottom || (box.scrollHeight - box.scrollTop - box.clientHeight < 60);
    if (!chatMsgs.length) {
      box.innerHTML = '<div class="chat-empty">No messages on this channel yet.<br>Say hi!</div>';
      return;
    }
    box.innerHTML = chatMsgs.map((m) => {
      const ts = new Date(m.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      return '<div class="chat-row" data-mid="' + m.id + '"><span class="chat-ts">' + esc(ts) + '</span>' +
        (m.source === "irc" ? '<span class="chat-irc">IRC</span>' : "") + (m.verified ? '<span class="chat-verified" title="Signed-in user">&#10003;</span>' : "") +
        '<span class="chat-nick" style="color:' + nickColor(m.nick) + '">' + esc(m.nick) + '</span>' +
        '<span class="chat-txt">' + esc(m.text) + "</span></div>";
    }).join("");
    if (nearBottom) box.scrollTop = box.scrollHeight;
  }
  function openChat() {
    if (detailsOpen()) closeDetails();
    $("chat").hidden = false;
    $("chatUnread").hidden = true;
    updateChatHeader();
    renderChatMessages(true);
    if (!chatNick) {
      $("chatNickBar").hidden = false;
      $("chatNickInput").focus();
    } else {
      $("chatInput").focus();
    }
    screen.classList.add("show-osd");
  }
  function closeChat() { $("chat").hidden = true; showOsd(); }
  function toggleChat() { chatOpen() ? closeChat() : openChat(); }

  function saveNick(raw) {
    const clean = String(raw || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 20);
    if (clean.length < 2) {
      showChatError("Nick must be 2-20 letters, numbers, _ or -.");
      return false;
    }
    chatNick = clean;
    try { localStorage.setItem(NICK_KEY, chatNick); } catch (e) {}
    $("chatNickBar").hidden = true;
    updateChatHeader();
    $("chatInput").focus();
    return true;
  }
  function sendChatMessage(rawText) {
    if (cur < 0 || !channels[cur]) return;
    if (!chatNick) {
      $("chatNickBar").hidden = false;
      $("chatNickInput").focus();
      showChatError("Pick a nick first.");
      return;
    }
    const text = String(rawText || "").trim();
    if (!text) return;
    if (!ws || ws.readyState !== 1) {
      showChatError("Reconnecting to chat...");
      connectWS();
      return;
    }
    try {
      ws.send(JSON.stringify({
        type: "chat_send",
        channel: channels[cur].slug,
        nick: chatNick,
        text,
        clientId,
      }));
      $("chatInput").value = "";
    } catch (e) {
      showChatError("Could not send message.");
    }
  }

  // Reactions + WebSocket
  let ws = null;
  let wsRetry = 1000;
  let wsTimer = null;
  let reactCounts = {};
  let toastTimer = null;
  function showGuideToast(msg) {
    const el = $("guideToast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }
  function renderReactCounts(counts) {
    reactCounts = counts || {};
    document.querySelectorAll("#reactBar .react-btn").forEach((b) => {
      const em = b.dataset.emoji;
      const n = reactCounts[em] || 0;
      const rc = b.querySelector(".rc");
      if (rc) rc.textContent = n > 999 ? (n / 1000).toFixed(1) + "k" : String(n);
    });
  }
  function spawnFloatingEmoji(emoji) {
    const layer = $("floatReactions");
    if (!layer) return;
    const span = document.createElement("span");
    span.className = "float-emoji";
    span.textContent = emoji;
    const rightPct = 6 + Math.random() * 24;
    span.style.right = rightPct.toFixed(1) + "%";
    span.style.setProperty("--dx1", ((Math.random() - 0.5) * 30).toFixed(0) + "px");
    span.style.setProperty("--dx2", ((Math.random() - 0.5) * 50).toFixed(0) + "px");
    layer.appendChild(span);
    setTimeout(() => span.remove(), 2300);
  }
  function subscribeCurrentChannel() {
    if (cur < 0 || !channels[cur]) return;
    const slug = channels[cur].slug;
    if (ws && ws.readyState === 1) {
      try { ws.send(JSON.stringify({ type: "subscribe", channel: slug })); } catch (e) {}
    }
    fetch("/api/reactions?ch=" + encodeURIComponent(slug), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && cur >= 0 && channels[cur].slug === d.channel) renderReactCounts(d.counts); })
      .catch(() => {});
    fetch("/api/chat?ch=" + encodeURIComponent(slug), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && cur >= 0 && channels[cur].slug === d.channel) {
          chatMsgs = Array.isArray(d.messages) ? d.messages : [];
          if (typeof d.viewers === "number") chatViewers = Math.max(1, d.viewers);
          updateChatHeader();
          if (chatOpen()) renderChatMessages(true);
        }
      })
      .catch(() => {});
  }
  function connectWS() {
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    try {
      ws = new WebSocket(proto + "//" + location.host + "/ws/");
    } catch (e) { return; }
    ws.addEventListener("open", () => {
      wsRetry = 1000;
      if (cur >= 0 && channels[cur]) {
        try { ws.send(JSON.stringify({ type: "subscribe", channel: channels[cur].slug })); } catch (e) {}
      }
    });
    ws.addEventListener("message", (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (!msg || cur < 0 || !channels[cur]) return;
      if (msg.type === "chat_error") { showChatError(msg.error || "Chat error."); return; }
      const msgCh = msg.channel || (msg.message && msg.message.channel);
      if (msgCh && msgCh !== channels[cur].slug) return;
      if (msg.type === "counts" && msg.counts) {
        renderReactCounts(msg.counts);
      } else if (msg.type === "reaction") {
        if (msg.counts) renderReactCounts(msg.counts);
        if (msg.sender !== clientId && msg.emoji) spawnFloatingEmoji(msg.emoji);
      } else if (msg.type === "viewers" && typeof msg.count === "number") {
        chatViewers = Math.max(1, msg.count);
        updateChatHeader();
      } else if (msg.type === "chat_history" && Array.isArray(msg.messages)) {
        chatMsgs = msg.messages;
        if (chatOpen()) renderChatMessages(true);
      } else if (msg.type === "chat_msg" && msg.message) {
        if (!chatMsgs.some((x) => x.id === msg.message.id)) {
          chatMsgs.push(msg.message);
          if (chatMsgs.length > 100) chatMsgs.shift();
        }
        if (chatOpen()) renderChatMessages(false);
        else $("chatUnread").hidden = false;
      } else if (msg.type === "chat_delete" && typeof msg.id === "number") {
        chatMsgs = chatMsgs.filter((x) => x.id !== msg.id);
        if (chatOpen()) renderChatMessages(false);
      }
    });
    ws.addEventListener("close", () => {
      ws = null;
      clearTimeout(wsTimer);
      wsTimer = setTimeout(() => { wsRetry = Math.min(15000, wsRetry * 1.6); connectWS(); }, wsRetry);
    });
    ws.addEventListener("error", () => { try { ws.close(); } catch (e) {} });
  }
  async function sendReaction(emoji) {
    if (cur < 0 || !channels[cur]) return;
    const ch = channels[cur];
    const bar = $("reactBar");
    try {
      const r = await fetch("/api/reactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: ch.slug, emoji, clientId }),
      });
      if (r.status === 429) {
        if (bar) {
          bar.classList.remove("rate-limited");
          void bar.offsetWidth;
          bar.classList.add("rate-limited");
        }
        return;
      }
      if (r.ok) {
        const d = await r.json();
        if (cur >= 0 && channels[cur].slug === d.channel) {
          renderReactCounts(d.counts);
          spawnFloatingEmoji(emoji);
        }
      }
    } catch (e) {
      // Offline fallback: still animate locally so UI feels responsive
      spawnFloatingEmoji(emoji);
    }
  }

  // ---------- helpers ----------
  const nowSec = () => Date.now() / 1000;

  function videoUrl(p) {
    return ARCHIVE + encodeURIComponent(p.id) + "/" + p.file.split("/").map(encodeURIComponent).join("/");
  }
  function bugUrl(ch) { return "/bugs/" + ch.slug + ".svg"; }

  // ---------- live streams (e.g. Vaughn Live 24/7 channels) ----------
  // A channel with "type": "live_hls" plays a public HLS URL directly in the
  // <video> element (hls.js, or natively on Safari). The viewer's browser
  // fetches the stream straight from the stream host; nothing is relayed.
  function isLive(ch) { return !!(ch && ch.type === "live_hls" && ch.hls); }
  function liveTitle(ch) { return ch.live_title || ("LIVE: " + ch.name); }
  let hls = null;          // current hls.js instance
  let liveSlug = null;     // slug of the live channel currently attached
  let liveRetryTimer = null;
  let liveRetries = 0;

  function stopLive() {
    clearTimeout(liveRetryTimer);
    liveRetryTimer = null;
    if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
    if (liveSlug) {
      liveSlug = null;
      try { video.pause(); video.removeAttribute("src"); video.load(); } catch (e) {}
    }
  }

  function liveFailed(ch, why) {
    if (liveSlug !== ch.slug || cur < 0 || channels[cur] !== ch) return;
    console.warn("3nd3r TV: live stream problem on", ch.slug, why);
    showStatic(liveRetries >= 2 ? "LIVE STREAM OFFLINE \u2013 RETRYING\u2026" : "LIVE STREAM BUFFERING\u2026");
    liveRetries++;
    clearTimeout(liveRetryTimer);
    liveRetryTimer = setTimeout(() => {
      liveRetryTimer = null;
      if (cur >= 0 && channels[cur] === ch && tuned) { stopLive(); startLive(ch); }
    }, Math.min(30000, 4000 * Math.max(1, liveRetries)));
  }

  function startLive(ch) {
    if (liveSlug === ch.slug) return;
    stopLive();
    liveSlug = ch.slug;
    loadedKey = "live|" + ch.slug;
    video.dataset.offset = "0";
    lastProgress = { t: 0, at: Date.now() };
    loadStartedAt = Date.now();
    playedSinceLoad = false;
    const url = ch.hls;
    if (window.Hls && window.Hls.isSupported()) {
      const h = new window.Hls({ liveSyncDurationCount: 3, backBufferLength: 30 });
      hls = h;
      h.on(window.Hls.Events.MANIFEST_PARSED, () => { if (hls === h) video.play().catch(() => {}); });
      h.on(window.Hls.Events.ERROR, (ev, data) => {
        if (hls !== h || !data || !data.fatal) return;
        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && liveRetries < 2) {
          liveRetries++;
          try { h.recoverMediaError(); return; } catch (e) {}
        }
        liveFailed(ch, data.type + " " + data.details);
      });
      h.loadSource(url);
      h.attachMedia(video);
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = url;
      video.load();
      video.play().catch(() => {});
    } else {
      showStatic("LIVE STREAM NOT SUPPORTED IN THIS BROWSER");
    }
  }

  function tickLive(ch) {
    if (liveSlug !== ch.slug) startLive(ch);
    if (liveSlug === ch.slug && !liveRetryTimer) {
      if (video.paused && video.readyState >= 2 && !video.ended) video.play().catch(() => {});
      // Live playback that stops advancing for a while: reconnect.
      if (!document.hidden && playedSinceLoad && Date.now() - lastProgress.at > 30000) {
        lastProgress.at = Date.now();
        liveFailed(ch, "stalled");
      } else if (!document.hidden && !playedSinceLoad && Date.now() - loadStartedAt > 60000) {
        loadStartedAt = Date.now();
        liveFailed(ch, "never started");
      }
    }
    updateLiveOsd(ch);
    if (detailsOpen()) renderDetails();
    if (guideOpen()) updateNowLine();
  }

  function updateLiveOsd(ch) {
    $("clock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    $("osdCh").textContent = "CH " + ch.number;
    $("osdName").textContent = ch.name;
    $("osdTitle").innerHTML = '<span class="badge live-badge">LIVE</span> ' + esc(liveTitle(ch));
    $("osdYear").textContent = "";
    $("osdRewind").hidden = true;
    $("osdTimes").textContent = "LIVE \u00b7 24/7";
    $("osdProgress").style.width = "100%";
    $("osdNext").innerHTML = ch.page ? "<b>STREAMING FROM</b> &nbsp;" + esc(ch.source_name || "Vaughn Live") : "";
  }
  function fmtClock(sec) {
    return new Date(sec * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  function fmtDur(sec) {
    sec = Math.round(sec);
    const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    if (h && m) return h + " HR " + m + " MIN";
    if (h) return h + " HR";
    if (m) return m + " MIN";
    return sec + " SEC";
  }
  function fmtMS(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const mm = h ? String(m).padStart(2, "0") : String(m);
    return (h ? h + ":" : "") + mm + ":" + String(s).padStart(2, "0");
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function slotW() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--slot-w")) || 220; }
  function labelW() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--label-w")) || 230; }

  // Where is the channel at time t (unix seconds)?
  function locate(ch, t) {
    if (isLive(ch)) {
      // Live streams have no schedule: one "program" covering the whole guide window.
      const start = Math.floor(t / 1800) * 1800 - 86400;
      return { idx: 0, offset: t - start, start, end: start + 2 * 86400, program: { id: "live", file: "", title: liveTitle(ch), duration: 2 * 86400, year: null, rewind: false } };
    }
    const total = ch.duration;
    let x = (t - epoch + (ch.offset || 0)) % total;
    if (x < 0) x += total;
    const ps = ch.programs;
    for (let i = 0; i < ps.length; i++) {
      if (x < ps[i].duration) {
        return { idx: i, offset: x, start: t - x, end: t - x + ps[i].duration, program: ps[i] };
      }
      x -= ps[i].duration;
    }
    return { idx: 0, offset: 0, start: t, end: t + ps[0].duration, program: ps[0] };
  }

  // Programs overlapping [from, to)
  function lineup(ch, from, to) {
    const out = [];
    let pos = locate(ch, from);
    let guard = 0;
    while (pos.start < to && guard++ < 5000) {
      out.push(pos);
      pos = locate(ch, pos.end + 0.001);
    }
    return out;
  }

  // ---------- static ----------
  const canvas = $("static");
  const ctx = canvas.getContext("2d");
  let staticRAF = null;
  function drawStatic() {
    const w = (canvas.width = 160), h = (canvas.height = 120);
    const img = ctx.createImageData(w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    staticRAF = requestAnimationFrame(drawStatic);
  }
  let staticHintTimer = null;
  function showStatic(label) {
    canvas.hidden = false;
    $("staticLabel").hidden = false;
    $("staticLabel").textContent = label || "SEARCHING FOR SIGNAL\u2026";
    if (!staticRAF) drawStatic();
    clearTimeout(staticHintTimer);
    staticHintTimer = setTimeout(() => { if (!canvas.hidden) $("staticHint").hidden = false; }, 4000);
  }
  function hideStatic() {
    canvas.hidden = true;
    $("staticLabel").hidden = true;
    clearTimeout(staticHintTimer); $("staticHint").hidden = true;
    if (staticRAF) { cancelAnimationFrame(staticRAF); staticRAF = null; }
  }

  // ---------- OSD ----------
  function showOsd(ms) {
    screen.classList.add("show-osd");
    clearTimeout(osdTimer);
    osdTimer = setTimeout(() => { if (!guideOpen() && !detailsOpen() && !chatOpen()) screen.classList.remove("show-osd"); }, ms || OSD_MS);
  }

  // ---------- playback ----------
  // When a file ends before its scheduled slot does, play the next program
  // straight away instead of reloading the finished file from the start.
  // early = { ch, fromIdx, playIdx, startedAt }
  let early = null;

  function earlyTarget(ch, t, pos) {
    if (!early || early.ch !== ch.slug) return null;
    const n = ch.programs.length;
    for (let guard = 0; guard < n; guard++) {
      const p = ch.programs[early.playIdx];
      const off = Math.max(0, t - early.startedAt);
      // If this next program has itself finished, keep moving forward.
      if (off >= p.duration - 0.35 && n > 1) {
        early = { ch: ch.slug, fromIdx: early.fromIdx, playIdx: (early.playIdx + 1) % n, startedAt: t };
        continue;
      }
      if (pos.idx === early.fromIdx) {
        return { program: p, idx: early.playIdx, offset: off, start: early.startedAt, end: early.startedAt + p.duration, early: true, scheduled: pos };
      }
      // Schedule has reached the program we started early. Keep our timeline
      // until the schedule catches up, so we do not jump back to its start.
      if (pos.idx === early.playIdx) {
        if (pos.offset + 1.5 < off) {
          return { program: p, idx: early.playIdx, offset: off, start: early.startedAt, end: early.startedAt + p.duration, early: true, scheduled: pos };
        }
        early = null;
        return null;
      }
      early = null;
      return null;
    }
    early = null;
    return null;
  }

  function advanceAfterEnd(ch, finishedIdx) {
    const n = ch.programs.length;
    if (n < 2) return;
    early = { ch: ch.slug, fromIdx: finishedIdx, playIdx: (finishedIdx + 1) % n, startedAt: nowSec() };
    skip = null;
    loadedKey = null;
  }

  function loadedIndex() {
    if (!loadedKey) return null;
    const parts = String(loadedKey).split("|");
    const idx = parseInt(parts[1], 10);
    return Number.isFinite(idx) ? idx : null;
  }

  function currentTarget(ch) {
    const t = nowSec();
    const pos = locate(ch, t);
    if (skip && skip.ch === ch.slug) {
      if (t < skip.until && pos.idx === skip.failedIdx) {
        const p = ch.programs[skip.playIdx];
        return { program: p, idx: skip.playIdx, offset: Math.max(0, t - skip.startedAt), start: skip.startedAt, end: skip.until, skipped: true, scheduled: pos };
      }
      skip = null;
    }
    const adv = earlyTarget(ch, t, pos);
    if (adv) return adv;
    return pos;
  }

  function loadProgram(ch, target, force) {
    const p = target.program;
    const key = ch.slug + "|" + target.idx + "|" + p.id + "|" + p.file + (target.skipped ? "|skip" : "");
    if (key === loadedKey && !force) return;
    loadedKey = key;
    video.src = videoUrl(p);
    video.dataset.offset = String(target.offset);
    video.load();
    lastProgress = { t: 0, at: Date.now() };
    loadStartedAt = Date.now();
    playedSinceLoad = false;
  }

  function seekToSchedule() {
    if (cur < 0) return;
    const ch = channels[cur];
    if (isLive(ch)) return;
    const target = currentTarget(ch);
    const want = target.offset;
    if (isFinite(video.duration) && video.duration > 0 && want > video.duration - 1) {
      // Scheduled position is past the real end of this file. Move on.
      const fin = loadedIndex();
      if (fin != null && fin === target.idx && !target.early) {
        advanceAfterEnd(ch, fin);
        loadedKey = null;
        tick(true);
      }
      return;
    }
    if (Math.abs(video.currentTime - want) > 2.5) {
      try { video.currentTime = want; } catch (e) {}
    }
  }

  video.addEventListener("loadedmetadata", () => {
    const off = parseFloat(video.dataset.offset || "0");
    if (off > 0 && isFinite(video.duration) && video.duration > 0 && off >= video.duration - 1) {
      // This file is already over at the scheduled position. Do not restart it.
      if (cur >= 0) {
        const ch = channels[cur];
        const fin = loadedIndex();
        if (fin != null) {
          advanceAfterEnd(ch, fin);
          tick(true);
          return;
        }
      }
    }
    if (off > 0 && (!isFinite(video.duration) || off < video.duration - 1)) {
      try { video.currentTime = off; } catch (e) {}
    }
    video.play().catch(() => {});
  });
  video.addEventListener("playing", () => {
    if (!tuneTimer) hideStatic();
    if (liveSlug) liveRetries = 0;
    lastProgress.at = Date.now();
  });
  video.addEventListener("timeupdate", () => {
    if (video.currentTime !== lastProgress.t) {
      lastProgress = { t: video.currentTime, at: Date.now() };
      playedSinceLoad = true;
    }
  });
  // Data still arriving while the file opens, seeks, or buffers is progress too.
  ["loadedmetadata", "loadeddata", "canplay", "seeked", "progress"].forEach((ev) => {
    video.addEventListener(ev, () => {
      if (!playedSinceLoad || video.readyState < 3) lastProgress.at = Date.now();
    });
  });
  video.addEventListener("error", () => {
    if (cur >= 0 && isLive(channels[cur])) { if (tuned && liveSlug && !hls) liveFailed(channels[cur], "video error"); return; }
    if (tuned && loadedKey) failCurrent("error");
  });
  video.addEventListener("ended", () => {
    if (cur >= 0 && isLive(channels[cur])) { if (tuned) liveFailed(channels[cur], "ended"); return; }
    if (tuned && cur >= 0) {
      const ch = channels[cur];
      const fin = loadedIndex();
      const sched = locate(ch, nowSec());
      // If the schedule is still on the program that just ended, go to the next one.
      if (fin != null && (sched.idx === fin || (early && early.ch === ch.slug && early.playIdx === fin) || (skip && skip.ch === ch.slug && skip.playIdx === fin))) {
        advanceAfterEnd(ch, fin);
        tick(true);
        return;
      }
    }
    loadedKey = null;
    tick(true);
  });

  function failCurrent(reason) {
    if (cur < 0) return;
    const ch = channels[cur];
    const t = nowSec();
    const pos = locate(ch, t);
    const failedIdx = skip && skip.ch === ch.slug ? skip.playIdx : pos.idx;
    const n = ch.programs.length;
    if (n < 2) { showStatic("NO SIGNAL"); return; }
    let nextIdx = (failedIdx + 1) % n;
    if (skip && skip.ch === ch.slug && skip.tries >= n - 1) { showStatic("NO SIGNAL"); return; }
    const tries = skip && skip.ch === ch.slug ? skip.tries + 1 : 1;
    skip = { ch: ch.slug, failedIdx: pos.idx, playIdx: nextIdx, startedAt: t, until: pos.end, tries };
    console.warn("3nd3r TV: " + reason + " on", ch.programs[failedIdx].id, "- skipping to next item");
    loadedKey = null;
    showStatic("LOST SIGNAL \u2013 SKIPPING AHEAD\u2026");
    clearTimeout(tuneTimer);
    tuneTimer = setTimeout(() => { tuneTimer = null; tick(true); }, STATIC_MS);
  }

  function tick(force) {
    if (!tuned || cur < 0 || tuneTimer) return;
    const ch = channels[cur];
    if (isLive(ch)) { tickLive(ch); return; }
    const target = currentTarget(ch);
    loadProgram(ch, target, force);
    if (!video.paused && video.readyState >= 1) seekToSchedule();
    // stall detection. Time spent opening or buffering a file (before it has
    // played, or while it has too little data) is not a stall unless it drags
    // on past LOAD_STALL_MS. A file that never gets metadata is given OPEN_STALL_MS.
    if (!document.hidden && loadedKey && video.readyState < 1 && !video.error && Date.now() - loadStartedAt > OPEN_STALL_MS) {
      loadStartedAt = Date.now();
      failCurrent("stall");
      return;
    }
    const buffering = !playedSinceLoad || video.readyState < 3 || video.seeking;
    const stallLimit = buffering ? LOAD_STALL_MS : STALL_MS;
    if (!document.hidden && !video.paused && video.readyState >= 1 && Date.now() - lastProgress.at > stallLimit) {
      lastProgress.at = Date.now();
      failCurrent("stall");
      return;
    }
    if (video.paused && video.readyState >= 2 && !video.ended) video.play().catch(() => {});
    updateOsd(ch, target);
    if (detailsOpen()) renderDetails();
    if (guideOpen()) updateNowLine();
  }

  function updateOsd(ch, target) {
    const p = target.program;
    $("clock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    $("osdCh").textContent = "CH " + ch.number;
    $("osdName").textContent = ch.name;
    $("osdTitle").textContent = p.title;
    $("osdYear").textContent = p.year || "";
    $("osdRewind").hidden = !p.rewind;
    const sched = target.scheduled || target;
    $("osdTimes").textContent = fmtClock(sched.start) + " \u2013 " + fmtClock(sched.end);
    const played = target.skipped ? Math.min(p.duration, nowSec() - target.startedAt) : target.offset;
    $("osdProgress").style.width = Math.min(100, (played / p.duration) * 100).toFixed(2) + "%";
    const nextPos = locate(ch, sched.end + 0.001);
    $("osdNext").innerHTML = "<b>UP NEXT " + esc(fmtClock(nextPos.start)) + "</b> &nbsp;" + esc(nextPos.program.title);
  }

  // ---------- tuning ----------
  function tune(i, opts) {
    opts = opts || {};
    if (i < 0) i = channels.length - 1;
    if (i >= channels.length) i = 0;
    const first = !tuned;
    tuned = true;
    document.body.classList.remove("mode-landing");
    $("landing").hidden = true;
    $("watch").hidden = false;
    if (i === cur && !first && !opts.force) { showOsd(); return; }
    if (cur >= 0) lastCh = cur;
    cur = i;
    skip = null;
    early = null;
    loadedKey = null;
    stopLive();
    liveRetries = 0;
    const ch = channels[cur];
    $("bug").src = bugUrl(ch);
    $("bug").onerror = () => { $("bug").src = "/bugs/default.svg"; };
    $("osdBug").src = bugUrl(ch);
    $("osdBug").onerror = () => { $("osdBug").src = "/bugs/default.svg"; };
    document.title = ch.number + " " + ch.name + " \u2013 3nd3r TV";
    const path = "/" + ch.slug;
    if (location.pathname !== path) history[opts.replace ? "replaceState" : "pushState"]({ ch: ch.slug }, "", path);
    video.pause();
    showStatic("SEARCHING FOR SIGNAL\u2026");
    showOsd();
    clearTimeout(tuneTimer);
    tuneTimer = setTimeout(() => { tuneTimer = null; tick(true); }, first ? 600 : STATIC_MS);
    saveLastWatched(ch);
    syncFavUI();
    renderReactCounts({});
    chatMsgs = [];
    chatViewers = 1;
    $("chatUnread").hidden = true;
    updateChatHeader();
    if (chatOpen()) renderChatMessages(true);
    subscribeCurrentChannel();
    if (guideOpen()) { markGuideCurrent(); }
    if (detailsOpen()) renderDetails();
  }

  function channelFromPath() {
    const slug = decodeURIComponent(location.pathname.replace(/^\/+|\/+$/g, "")).toLowerCase();
    if (!slug) return -1;
    return channels.findIndex((c) => c.slug === slug || c.number === slug || String(parseInt(c.number, 10)) === slug);
  }

  // ---------- sound ----------
  function setMuted(m) {
    video.muted = m;
    $("muteBtn").textContent = m ? "🔇" : "🔊";
    $("unmuteHint").hidden = !m || !tuned;
    try { localStorage.setItem("3nd3r-tv-sound", m ? "0" : "1"); } catch (e) {}
  }
  function toggleMute() { setMuted(!video.muted); showOsd(); }

  // ---------- guide ----------
  function guideOpen() { return !$("guide").hidden; }
  function detailsOpen() { return !$("details").hidden; }

  function openGuide() {
    $("guide").hidden = false;
    renderGuide();
    screen.classList.add("show-osd");
  }
  function closeGuide() { $("guide").hidden = true; showOsd(); }
  function toggleGuide() { guideOpen() ? closeGuide() : openGuide(); }

  const CATEGORY_ORDER = ["Classic TV", "Cartoons", "Educational & Vintage", "Star Trek", "Doctor Who", "Stargate", "Sci-Fi Series", "Reality", "Movies", "Anime", "Live"];
  let guideCat = null;
  function catOf(ch) { return ch.category || "More"; }
  function guideCategories() {
    const present = [];
    channels.forEach((c) => { const k = catOf(c); if (!present.includes(k)) present.push(k); });
    present.sort((a, b) => {
      const ia = CATEGORY_ORDER.indexOf(a), ib = CATEGORY_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    });
    return present;
  }
  function renderCats() {
    const nav = $("guideCats");
    const cats = guideCategories();
    const favCount = channels.filter((c) => isFav(c.slug)).length;
    let html = '<button type="button" data-cat="" class="' + (guideCat ? "" : "active") + '">All<span class="cnt">' + channels.length + "</span></button>";
    html += '<button type="button" data-cat="Favorites" class="' + (guideCat === "Favorites" ? "active" : "") + '">&#9733; Favorites<span class="cnt">' + favCount + "</span></button>";
    for (const k of cats) {
      const n = channels.filter((c) => catOf(c) === k).length;
      html += '<button type="button" data-cat="' + esc(k) + '" class="' + (guideCat === k ? "active" : "") + '">' + esc(k) + '<span class="cnt">' + n + "</span></button>";
    }
    nav.innerHTML = html;
  }

  function renderGuide() {
    const grid = $("guideGrid");
    const now = nowSec();
    guideStart = Math.floor(now / SLOT) * SLOT - SLOT; // start one slot before now
    const slots = (GUIDE_HOURS * 3600) / SLOT + 1;
    const end = guideStart + slots * SLOT;
    const groups = guideCategories();
    const rows = [];
    let gridRow = 1;
    const favRows = [];
    channels.forEach((ch, ci) => { if (isFav(ch.slug)) favRows.push({ ch, ci }); });
    if (favRows.length) {
      rows.push({ cat: "Favorites" });
      for (const fr of favRows) rows.push(fr);
    }
    for (const k of groups) {
      rows.push({ cat: k });
      channels.forEach((ch, ci) => { if (catOf(ch) === k) rows.push({ ch, ci }); });
    }
    grid.style.gridTemplateColumns = "var(--label-w) repeat(" + slots + ", var(--slot-w))";
    grid.style.gridTemplateRows = "36px " + rows.map((r) => (r.cat ? "28px" : "var(--row-h)")).join(" ");
    let html = '<div class="g-corner">CHANNEL</div>';
    for (let s = 0; s < slots; s++) html += '<div class="g-time">' + esc(fmtClock(guideStart + s * SLOT)) + "</div>";
    const pps = PX_PER_SEC();
    for (const r of rows) {
      if (r.cat) {
        gridRow++;
        html += '<div class="g-cat" data-cat="' + esc(r.cat) + '"><span>' + esc(r.cat.toUpperCase()) + "</span></div>";
        continue;
      }
      const ch = r.ch, ci = r.ci;
      const isCur = ci === cur;
      const np = isLive(ch) ? { title: liveTitle(ch) } : locate(ch, now).program;
      gridRow++;
      const favOn = isFav(ch.slug);
      html += '<div class="g-chan' + (isCur ? " current" : "") + '" data-ch="' + ci + '" style="grid-row:' + gridRow + '"><div class="g-chan-in">' +
        '<span class="num">' + esc(ch.number) + '</span><img src="' + bugUrl(ch) + '" alt="" onerror="this.src=\'/bugs/default.svg\'">' +
        '<span class="nm">' + esc(ch.name) + '</span>' +
        '<button type="button" class="g-star' + (favOn ? " fav-active" : "") + '" data-slug="' + esc(ch.slug) + '" aria-label="Toggle favorite" aria-pressed="' + (favOn ? "true" : "false") + '" title="Favorite">' + (favOn ? "&#9733;" : "&#9734;") + '</button>' +
        '<span class="np">' + esc(np.title) + "</span></div></div>";
      html += '<div class="g-row' + (isCur ? " current" : "") + '" data-ch="' + ci + '" style="grid-row:' + gridRow + ';grid-column: 2 / span ' + slots + '">';
      if (isLive(ch)) {
        // One cell per guide slot, so the LIVE title is visible wherever the guide is scrolled.
        for (let s = 0; s < slots; s++) {
          const left = s * SLOT * pps, width = SLOT * pps - 3;
          html += '<div class="g-prog on g-live" data-ch="' + ci + '" style="left:' + left.toFixed(1) + "px;width:" + width.toFixed(1) + 'px" title="' + esc(liveTitle(ch)) + '">' +
            '<span class="t"><span class="badge live-badge">LIVE</span> ' + esc(liveTitle(ch)) + "</span>" +
            '<span class="m">Live 24/7 stream' + (ch.source_name ? " from " + esc(ch.source_name) : "") + "</span></div>";
        }
        html += "</div>";
        continue;
      }
      for (const pos of lineup(ch, guideStart, end)) {
        const a = Math.max(pos.start, guideStart), b = Math.min(pos.end, end);
        const left = (a - guideStart) * pps, width = (b - a) * pps - 3;
        if (width < 4) continue;
        const p = pos.program;
        const on = pos.start <= now && now < pos.end;
        html += '<div class="g-prog' + (on ? " on" : "") + '" data-ch="' + ci + '" style="left:' + left.toFixed(1) + "px;width:" + width.toFixed(1) + 'px" title="' + esc(p.title) + '">' +
          '<span class="t">' + esc(p.title) + "</span>" +
          '<span class="m">' + (p.year ? esc(p.year) + " " : "") + (p.rewind ? '<span class="badge">REWIND</span> ' : "") + esc(fmtDur(p.duration)) + "</span></div>";
      }
      html += "</div>";
    }
    grid.innerHTML = html;
    renderCats();
    updateNowLine();
    scrollGuideToNow();
  }
  function updateNowLine() {
    const x = labelW() + (nowSec() - guideStart) * PX_PER_SEC();
    const line = $("nowLine");
    line.style.left = x.toFixed(1) + "px";
    line.style.height = $("guideGrid").offsetHeight + "px";
  }
  function scrollGuideToNow() {
    const sc = $("guideScroll");
    sc.scrollLeft = Math.max(0, (nowSec() - guideStart) * PX_PER_SEC() - 30);
    const row = document.querySelector(".g-chan.current");
    if (row) sc.scrollTop = Math.max(0, row.offsetTop - sc.clientHeight / 2);
  }
  function markGuideCurrent() {
    document.querySelectorAll(".g-chan").forEach((el) => el.classList.toggle("current", +el.dataset.ch === cur));
    document.querySelectorAll(".g-row").forEach((el) => el.classList.toggle("current", +el.dataset.ch === cur));
  }

  // ---------- details ----------
  function openDetails() { if (chatOpen()) closeChat(); $("details").hidden = false; renderDetails(); screen.classList.add("show-osd"); }
  function closeDetails() { $("details").hidden = true; showOsd(); }
  function toggleDetails() { detailsOpen() ? closeDetails() : openDetails(); }

  function renderDetails() {
    if (cur < 0) return;
    const ch = channels[cur];
    const now = nowSec();
    const pos = locate(ch, now);
    $("detBug").src = bugUrl(ch);
    $("detCh").textContent = "CHANNEL " + ch.number;
    $("detName").textContent = ch.name;
    $("detBlurb").textContent = ch.blurb || "";
    const p = pos.program;
    if (isLive(ch)) {
      $("detNow").innerHTML = '<div class="lbl"><span class="badge live-badge">LIVE</span> ON NOW</div>' +
        '<div class="ttl">' + esc(liveTitle(ch)) + "</div>" +
        '<div class="tm"><span>Live 24/7 stream' + (ch.source_name ? " from " + esc(ch.source_name) : "") + "</span></div>";
      $("detList").innerHTML = '<li class="on"><span class="when">LIVE</span><span>' + esc(liveTitle(ch)) + '</span><span class="dur">24/7</span></li>';
      $("detLink").href = "/" + ch.slug;
      $("detLink").textContent = "tv.3nd3r.net/" + ch.slug;
      $("detArchive").href = ch.page || ch.hls;
      $("detArchive").textContent = "Watch on " + (ch.source_name || "Vaughn Live");
      syncFavUI();
      return;
    }
    $("detArchive").textContent = "Now playing on archive.org";
    $("detNow").innerHTML = '<div class="lbl">ON NOW' + (p.rewind ? ' <span class="badge">REWIND</span>' : "") + "</div>" +
      '<div class="ttl">' + esc(p.title) + (p.year ? ' <span style="color:var(--muted);font-weight:normal">(' + esc(p.year) + ")</span>" : "") + "</div>" +
      '<div class="progress"><div class="progress-bar" style="width:' + ((pos.offset / p.duration) * 100).toFixed(2) + '%"></div></div>' +
      '<div class="tm"><span>' + fmtMS(pos.offset) + " elapsed</span><span>" + fmtMS(p.duration - pos.offset) + " left</span></div>";
    const items = lineup(ch, now, now + 12 * 3600);
    $("detList").innerHTML = items.map((it, i) => '<li class="' + (i === 0 ? "on" : "") + '"><span class="when">' +
      (i === 0 ? "ON NOW" : esc(fmtClock(it.start))) + "</span><span>" + esc(it.program.title) +
      (it.program.rewind ? ' <span class="badge">REWIND</span>' : "") + '</span><span class="dur">' + esc(fmtDur(it.program.duration)) + "</span></li>").join("");
    $("detLink").href = "/" + ch.slug;
    $("detLink").textContent = "tv.3nd3r.net/" + ch.slug;
    $("detArchive").href = "https://archive.org/details/" + encodeURIComponent(p.id);
    syncFavUI();
  }

  // ---------- number entry ----------
  function pushDigit(d) {
    entryBuf += d;
    if (entryBuf.length > 3) entryBuf = d;
    const el = $("chanEntry");
    el.hidden = false;
    el.textContent = entryBuf;
    clearTimeout(entryTimer);
    entryTimer = setTimeout(commitEntry, 1800);
  }
  function commitEntry() {
    clearTimeout(entryTimer);
    $("chanEntry").hidden = true;
    if (!entryBuf) return;
    const n = parseInt(entryBuf, 10);
    entryBuf = "";
    const i = channels.findIndex((c) => parseInt(c.number, 10) === n);
    if (i >= 0) tune(i);
    else { showOsd(); $("osdNext").textContent = "NO CHANNEL " + n; }
  }

  // ---------- input ----------
  function startFromLanding() {
    if (tuned) return;
    const i = channelFromPath();
    tune(i >= 0 ? i : 0, { replace: true });
    setMuted(true);
  }

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Keys pressed on a link (e.g. Donate) belong to the link, not channel tuning.
    if (e.target && e.target.closest && e.target.closest("a[href], input, textarea, select")) return;
    if (!tuned) { e.preventDefault(); startFromLanding(); return; }
    const k = e.key;
    if (/^[0-9]$/.test(k)) { pushDigit(k); return; }
    switch (k) {
      case "Enter": if (entryBuf) commitEntry(); else showOsd(); break;
      case "ArrowUp": case "PageUp": case "ChannelUp": e.preventDefault(); tune(cur + 1); break;
      case "ArrowDown": case "PageDown": case "ChannelDown": e.preventDefault(); tune(cur - 1); break;
      case "ArrowRight": if (guideOpen()) $("guideScroll").scrollLeft += slotW(); break;
      case "ArrowLeft": if (guideOpen()) $("guideScroll").scrollLeft -= slotW(); break;
      case "g": case "G": toggleGuide(); break;
      case "l": case "L": case "i": case "I": toggleDetails(); break;
      case "m": case "M": toggleMute(); break;
      case "f": case "F": toggleFull(); break;
      case "s": case "S": if (cur >= 0) toggleFav(channels[cur].slug); break;
      case "c": case "C": toggleChat(); break;
      case "Backspace": if (lastCh >= 0) tune(lastCh); break;
      case "Escape":
        if (guideOpen()) closeGuide();
        else if (detailsOpen()) closeDetails();
        else if (chatOpen()) closeChat();
        else if (!$("authModal").hidden) closeAuthModal();
        else showOsd();
        break;
      default: showOsd();
    }
  });

  function toggleFull() {
    const doc = document;
    const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement;
    if (fsEl || video.webkitDisplayingFullscreen) {
      if (fsEl) (doc.exitFullscreen || doc.webkitExitFullscreen || (() => {})).call(doc);
      else if (video.webkitExitFullscreen) video.webkitExitFullscreen();
      return;
    }
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    // iPhone Safari has no element fullscreen; fall back to the video's native player.
    const iosVideo = () => { if (video.webkitEnterFullscreen) { try { video.webkitEnterFullscreen(); } catch (e) {} } };
    if (req && (doc.fullscreenEnabled || doc.webkitFullscreenEnabled)) {
      try { const r = req.call(el); if (r && r.catch) r.catch(iosVideo); } catch (e) { iosVideo(); }
    } else iosVideo();
  }

  $("tuneBtn").addEventListener("click", startFromLanding);
  $("landing").addEventListener("click", (e) => { if (!e.target.closest("a")) startFromLanding(); });
  $("unmuteHint").addEventListener("click", (e) => { e.stopPropagation(); setMuted(false); });

  let touchY = null;
  screen.addEventListener("click", (e) => {
    if (e.target.closest(".controls") || e.target.closest(".unmute-hint") || e.target.closest(".react-bar")) return;
    if (guideOpen()) { closeGuide(); return; }
    if (detailsOpen()) { closeDetails(); return; }
    if (chatOpen()) { closeChat(); return; }
    if (screen.classList.contains("show-osd")) screen.classList.remove("show-osd"); else showOsd();
  });
  screen.addEventListener("mousemove", () => { if (!screen.classList.contains("show-osd")) showOsd(); });
  screen.addEventListener("touchstart", (e) => { touchY = e.touches[0].clientY; }, { passive: true });
  screen.addEventListener("touchend", (e) => {
    if (touchY === null) return;
    const dy = e.changedTouches[0].clientY - touchY;
    touchY = null;
    if (Math.abs(dy) > 70 && !guideOpen() && !detailsOpen() && !chatOpen()) tune(dy < 0 ? cur + 1 : cur - 1);
  }, { passive: true });

  document.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation();
    switch (b.dataset.act) {
      case "prev": tune(cur - 1); break;
      case "next": tune(cur + 1); break;
      case "mute": toggleMute(); break;
      case "fav": if (cur >= 0) toggleFav(channels[cur].slug); break;
      case "chat": toggleChat(); break;
      case "close-chat": closeChat(); break;
      case "auth": openAuthModal(); break;
      case "close-auth": closeAuthModal(); break;
      case "info": case "list": toggleDetails(); break;
      case "guide": toggleGuide(); break;
      case "full": toggleFull(); break;
      case "close": if (guideOpen()) closeGuide(); if (detailsOpen()) closeDetails(); break;
      case "guide-left": $("guideScroll").scrollLeft -= slotW() * 2; break;
      case "guide-right": $("guideScroll").scrollLeft += slotW() * 2; break;
      case "guide-now": scrollGuideToNow(); break;
    }
  }));

  $("guideCats").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-cat]");
    if (!b) return;
    const k = b.dataset.cat;
    if (k === "Favorites" && !channels.some((c) => isFav(c.slug))) {
      showGuideToast("No favorites yet — tap ★ on any channel to pin it here.");
      return;
    }
    const hdr = k ? Array.from(document.querySelectorAll(".g-cat")).find((el) => el.dataset.cat === k) : null;
    if (hdr) $("guideScroll").scrollTop = Math.max(0, hdr.offsetTop - 36);
    else $("guideScroll").scrollTop = 0;
    document.querySelectorAll("#guideCats button").forEach((x) => x.classList.toggle("active", x.dataset.cat === k));
  });

  $("chatNickBtn").addEventListener("click", () => {
    const bar = $("chatNickBar");
    bar.hidden = !bar.hidden;
    if (!bar.hidden) { $("chatNickInput").value = chatNick; $("chatNickInput").focus(); }
  });
  $("chatNickBar").addEventListener("submit", (e) => {
    e.preventDefault();
    saveNick($("chatNickInput").value);
  });
  $("authModal").addEventListener("click", (e) => { if (e.target === $("authModal")) closeAuthModal(); });
  $("authNickForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msgEl = $("authMsg");
    try {
      const r = await fetch("/api/me/nick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nick: $("authNickInput").value }),
      });
      const d = await r.json();
      if (!r.ok) { msgEl.textContent = d.error || "Could not update nick."; msgEl.hidden = false; return; }
      authUser.nick = d.nick;
      chatNick = d.nick;
      updateAuthUI();
      msgEl.textContent = "Saved reserved nick: " + d.nick;
      msgEl.hidden = false;
    } catch { msgEl.textContent = "Network error."; msgEl.hidden = false; }
  });
  $("authLogoutBtn").addEventListener("click", async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    authUser = null;
    updateAuthUI();
    closeAuthModal();
    if (ws) { try { ws.close(); } catch {} }
  });

  $("chatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    sendChatMessage($("chatInput").value);
  });

  $("reactBar").addEventListener("click", (e) => {
    const b = e.target.closest(".react-btn");
    if (!b) return;
    e.stopPropagation();
    showOsd();
    sendReaction(b.dataset.emoji);
  });

  $("guideGrid").addEventListener("click", (e) => {
    const star = e.target.closest(".g-star");
    if (star) {
      e.stopPropagation();
      toggleFav(star.dataset.slug);
      return;
    }
    const el = e.target.closest("[data-ch]");
    if (!el) return;
    tune(+el.dataset.ch);
    closeGuide();
    revealPlayer();
  });

  function revealPlayer() {
    try { window.scrollTo(0, 0); } catch (e) {}
    const w = $("watch");
    if (w && w.scrollIntoView) { try { w.scrollIntoView({ block: "start" }); } catch (e) { w.scrollIntoView(); } }
  }

  // On-screen "go to channel" for touch devices.
  $("gotoForm").addEventListener("submit", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const inp = $("gotoInput");
    const n = parseInt(inp.value.replace(/\D/g, ""), 10);
    inp.value = "";
    inp.blur();
    if (isNaN(n)) return;
    const i = channels.findIndex((c) => parseInt(c.number, 10) === n);
    if (i >= 0) { tune(i); revealPlayer(); }
    else { showOsd(); $("osdNext").textContent = "NO CHANNEL " + n; }
  });
  $("gotoForm").addEventListener("click", (e) => e.stopPropagation());

  window.addEventListener("popstate", () => {
    const i = channelFromPath();
    if (i >= 0) tune(i, { replace: true });
  });
  // Coming back to the tab: keep the loaded video, just resync to the schedule.
  // (Browsers pause or throttle background media, so reset the stall clock first.)
  document.addEventListener("visibilitychange", () => {
    lastProgress.at = Date.now();
    if (!document.hidden) tick(false);
  });
  window.addEventListener("resize", () => { if (guideOpen()) renderGuide(); });

  // ---------- boot ----------
  fetch("/channels.json", { cache: "no-cache" }).then((r) => r.json()).then((d) => {
    data = d;
    channels = d.channels.filter((c) => (c.programs && c.programs.length) || isLive(c));
    epoch = d.epoch || 0;
    const hours = channels.reduce((a, c) => a + (isLive(c) ? 0 : c.duration), 0) / 3600;
    $("landingStats").innerHTML = "<span>" + channels.length + " channels</span><span>&#9679;</span><span>" +
      Math.round(hours).toLocaleString() + " hours in rotation</span><span>&#9679;</span><span>24/7 synced schedule</span>";
    window._renderLandingChannels = function renderLandingChannels() {
      $("landingChannels").innerHTML = channels.map((c) => '<a href="/' + esc(c.slug) + '"><span class="num">' + esc(c.number) +
        '</span><img src="' + bugUrl(c) + '" alt="" onerror="this.src=\'/bugs/default.svg\'"><span class="nm">' + esc(c.name) + "</span>" +
        (isFav(c.slug) ? '<span class="fav-mark" aria-label="Favorite">&#9733;</span>' : "") + "</a>").join("");
    };
    window._renderLandingChannels();
    renderResumePrompt();
    connectWS();
    loadAuthState();
    $("landingChannels").addEventListener("click", (e) => {
      const a = e.target.closest("a");
      if (!a) return;
      e.preventDefault();
      const slug = a.getAttribute("href").slice(1);
      const i = channels.findIndex((c) => c.slug === slug);
      if (!tuned) { tuned = false; }
      document.body.classList.remove("mode-landing");
      $("landing").hidden = true;
      $("watch").hidden = false;
      tuned = true;
      tune(i, { force: true });
      setMuted(true);
    });
    // Deep link: go straight to the channel (muted autoplay is allowed).
    const i = channelFromPath();
    if (i >= 0) {
      $("landing").hidden = true;
      $("watch").hidden = false;
      tuned = true;
      tune(i, { replace: true, force: true });
      setMuted(true);
    }
    setInterval(() => tick(false), 1000);
    setInterval(() => { if (guideOpen()) renderGuide(); }, 5 * 60 * 1000);
    // Debug/testing hook: lets a client report what it thinks is on.
    window.tv3nd3r = {
      channels: () => channels,
      nowPlaying: (slug, t) => {
        const ch = channels.find((c) => c.slug === slug) || channels[cur];
        const pos = locate(ch, t == null ? nowSec() : t);
        return { channel: ch.slug, index: pos.idx, id: pos.program.id, file: pos.program.file, title: pos.program.title, offset: +pos.offset.toFixed(2), start: pos.start, end: pos.end };
      },
      videoState: () => ({ src: video.currentSrc, currentTime: video.currentTime, paused: video.paused, muted: video.muted, readyState: video.readyState, error: video.error && video.error.code, skip }),
      favorites: () => Array.from(favs),
      reactions: () => ({ ...reactCounts }),
      chatMessages: () => chatMsgs.slice(),
      authState: () => ({ providers: authProviders, user: authUser }),
    };
  }).catch((err) => {
    $("landingStats").textContent = "Could not load the channel lineup.";
    console.error(err);
  });
})();

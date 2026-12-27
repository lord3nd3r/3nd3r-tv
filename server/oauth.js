/* Optional OAuth2 providers (GitHub, Discord, Google) for 3nd3r TV.
 * Reads client IDs & secrets from environment (/etc/3nd3r-tv/env).
 * Unconfigured providers are disabled and hidden from the UI.
 */
"use strict";

function getOrigin() {
  return (process.env.PUBLIC_ORIGIN || "https://tv.3nd3r.net").replace(/\/+$/, "");
}

function getProviderConfig(name) {
  const origin = getOrigin();
  if (name === "github") {
    const clientId = (process.env.OAUTH_GITHUB_CLIENT_ID || "").trim();
    const clientSecret = (process.env.OAUTH_GITHUB_CLIENT_SECRET || "").trim();
    if (!clientId || !clientSecret) return null;
    return {
      name: "github",
      label: "GitHub",
      clientId,
      clientSecret,
      authorizeUrl: "https://github.com/login/oauth/authorize",
      tokenUrl: "https://github.com/login/oauth/access_token",
      scope: "read:user",
      callbackUrl: origin + "/api/auth/github/callback",
    };
  }
  if (name === "discord") {
    const clientId = (process.env.OAUTH_DISCORD_CLIENT_ID || "").trim();
    const clientSecret = (process.env.OAUTH_DISCORD_CLIENT_SECRET || "").trim();
    if (!clientId || !clientSecret) return null;
    return {
      name: "discord",
      label: "Discord",
      clientId,
      clientSecret,
      authorizeUrl: "https://discord.com/api/oauth2/authorize",
      tokenUrl: "https://discord.com/api/oauth2/token",
      scope: "identify",
      callbackUrl: origin + "/api/auth/discord/callback",
    };
  }
  if (name === "google") {
    const clientId = (process.env.OAUTH_GOOGLE_CLIENT_ID || "").trim();
    const clientSecret = (process.env.OAUTH_GOOGLE_CLIENT_SECRET || "").trim();
    if (!clientId || !clientSecret) return null;
    return {
      name: "google",
      label: "Google",
      clientId,
      clientSecret,
      authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      scope: "openid profile",
      callbackUrl: origin + "/api/auth/google/callback",
    };
  }
  return null;
}

function listConfiguredProviders() {
  const out = [];
  for (const name of ["github", "discord", "google"]) {
    const cfg = getProviderConfig(name);
    if (cfg) out.push({ id: cfg.name, label: cfg.label });
  }
  return out;
}

function buildAuthorizeUrl(cfg, state) {
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.callbackUrl,
    response_type: "code",
    scope: cfg.scope,
    state,
  });
  return cfg.authorizeUrl + "?" + params.toString();
}

async function exchangeCodeForProfile(cfg, code) {
  const form = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code,
    redirect_uri: cfg.callbackUrl,
    grant_type: "authorization_code",
  });
  const tokRes = await fetch(cfg.tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: form.toString(),
  });
  if (!tokRes.ok) throw new Error("Token exchange failed (" + tokRes.status + ")");
  const tok = await tokRes.json();
  const accessToken = tok.access_token;
  if (!accessToken) throw new Error("Missing access_token");

  if (cfg.name === "github") {
    const r = await fetch("https://api.github.com/user", {
      headers: { Authorization: "Bearer " + accessToken, "User-Agent": "3nd3r-tv", Accept: "application/json" },
    });
    if (!r.ok) throw new Error("GitHub user fetch failed");
    const u = await r.json();
    return { providerId: String(u.id), suggestedNick: u.login || "viewer", avatarUrl: u.avatar_url || "" };
  }
  if (cfg.name === "discord") {
    const r = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: "Bearer " + accessToken, Accept: "application/json" },
    });
    if (!r.ok) throw new Error("Discord user fetch failed");
    const u = await r.json();
    const avatarUrl = u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : "";
    return { providerId: String(u.id), suggestedNick: u.username || u.global_name || "viewer", avatarUrl };
  }
  if (cfg.name === "google") {
    const r = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: "Bearer " + accessToken, Accept: "application/json" },
    });
    if (!r.ok) throw new Error("Google userinfo fetch failed");
    const u = await r.json();
    return { providerId: String(u.sub), suggestedNick: u.given_name || u.name || "viewer", avatarUrl: u.picture || "" };
  }
  throw new Error("Unsupported provider");
}

module.exports = { getProviderConfig, listConfiguredProviders, buildAuthorizeUrl, exchangeCodeForProfile };

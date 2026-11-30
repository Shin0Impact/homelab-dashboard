import fs from "fs";
import path from "path";
import crypto from "crypto";
import { USERS_FILE } from "../config/constants.js";

const DIR = path.dirname(USERS_FILE);
const FILE = path.join(DIR, "homepage.json");
const UPTIME_FILE = path.join(DIR, "uptime.json");

const EMPTY = { groups: [], widgets: [], monitors: [], alerts: {} };

function atomic(file, content) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, content, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export function readHomepage() {
  try {
    const d = JSON.parse(fs.readFileSync(FILE, "utf-8"));
    return { ...EMPTY, ...d };
  } catch {
    return structuredClone(EMPTY);
  }
}

export function writeHomepage(doc) {
  atomic(FILE, JSON.stringify(doc, null, 2));
}

export function readUptime() {
  try {
    return JSON.parse(fs.readFileSync(UPTIME_FILE, "utf-8"));
  } catch {
    return {};
  }
}
export function writeUptime(data) {
  atomic(UPTIME_FILE, JSON.stringify(data));
}

// ---- widget catalogue (also served to the client to build forms) --------
export const WIDGET_TYPES = {
  adguard: { label: "AdGuard Home", fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:80" },
    { key: "username", label: "Username" },
    { key: "password", label: "Password", secret: true },
  ] },
  qbittorrent: { label: "qBittorrent", fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:8080" },
    { key: "username", label: "Username" },
    { key: "password", label: "Password", secret: true },
  ] },
  immich: { label: "Immich", fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:2283" },
    { key: "apiKey", label: "API key", secret: true },
  ] },
  frigate: { label: "Frigate", fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:5000" },
  ] },
  homeassistant: { label: "Home Assistant", fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:8123" },
    { key: "apiKey", label: "Long-lived access token", secret: true },
  ] },
  jellyfin: { label: "Jellyfin", fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:8096" },
    { key: "apiKey", label: "API key (Dashboard > API Keys)", secret: true },
  ] },
  sonarr: { label: "Sonarr", fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:8989" },
    { key: "apiKey", label: "API key (Settings > General)", secret: true },
  ] },
  radarr: { label: "Radarr", fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:7878" },
    { key: "apiKey", label: "API key (Settings > General)", secret: true },
  ] },
  // These only feed the Activity list on Home (no card of their own).
  lidarr: { label: "Lidarr", activityOnly: true, fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:8686" },
    { key: "apiKey", label: "API key (Settings > General)", secret: true },
  ] },
  plex: { label: "Plex", activityOnly: true, fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:32400" },
    { key: "apiKey", label: "Plex token", secret: true },
  ] },
  tautulli: { label: "Tautulli", activityOnly: true, fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:8181" },
    { key: "apiKey", label: "API key (Settings > Web Interface)", secret: true },
  ] },
  overseerr: { label: "Overseerr / Jellyseerr", activityOnly: true, fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:5055" },
    { key: "apiKey", label: "API key (Settings > General)", secret: true },
  ] },
  sabnzbd: { label: "SABnzbd", activityOnly: true, fields: [
    { key: "url", label: "URL", placeholder: "http://127.0.0.1:8080" },
    { key: "apiKey", label: "API key (Config > General)", secret: true },
  ] },
  // No URL or key: uses the free Open-Meteo forecast API from this server.
  weather: { label: "Weather", noUrl: true, fields: [
    { key: "latitude", label: "Latitude", placeholder: "32.70" },
    { key: "longitude", label: "Longitude", placeholder: "35.30" },
  ] },
};

// Alert channels. Secret fields are kept on the server and shown to the UI
// only as "<key>Set" flags, same as widget keys.
export const ALERT_FIELDS = [
  { key: "telegramToken", secret: true },
  { key: "telegramChatId" },
  { key: "webhookUrl", secret: true, url: true },
  { key: "haUrl", url: true },
  { key: "haToken", secret: true },
  { key: "haService" },
];

const str = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const id = (v) => (typeof v === "string" && /^[\w-]{1,64}$/.test(v) ? v : crypto.randomUUID());
const isHttpUrl = (u) => {
  try {
    return ["http:", "https:"].includes(new URL(u).protocol);
  } catch {
    return false;
  }
};

// Validate/normalise an incoming document. Secrets left blank keep the stored
// value so the UI never has to receive them.
export function sanitizeHomepage(input, existing) {
  const out = { groups: [], widgets: [], monitors: [], alerts: {} };

  for (const g of (Array.isArray(input?.groups) ? input.groups : []).slice(0, 30)) {
    const bookmarks = [];
    for (const b of (Array.isArray(g.bookmarks) ? g.bookmarks : []).slice(0, 100)) {
      const url = str(b.url, 500);
      if (!str(b.name, 80) || !isHttpUrl(url)) continue;
      bookmarks.push({ id: id(b.id), name: str(b.name, 80), url, icon: str(b.icon, 80) });
    }
    if (str(g.name, 60)) out.groups.push({ id: id(g.id), name: str(g.name, 60), bookmarks });
  }

  const oldWidgets = new Map((existing?.widgets || []).map((w) => [w.id, w]));
  for (const w of (Array.isArray(input?.widgets) ? input.widgets : []).slice(0, 30)) {
    const type = WIDGET_TYPES[w.type];
    if (!type) continue;
    const wid = id(w.id);
    const old = oldWidgets.get(wid);
    const cfg = {};
    for (const f of type.fields) {
      let v = str(w[f.key], 500);
      if (!v && f.secret && old?.[f.key]) v = old[f.key];
      cfg[f.key] = v;
    }
    if (type.noUrl) {
      const lat = Number(cfg.latitude), lon = Number(cfg.longitude);
      if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180) || cfg.latitude === "" || cfg.longitude === "") continue;
    } else if (!isHttpUrl(cfg.url)) continue;
    out.widgets.push({ id: wid, type: w.type, name: str(w.name, 60) || type.label, ...cfg });
  }

  for (const m of (Array.isArray(input?.monitors) ? input.monitors : []).slice(0, 60)) {
    const kind = ["http", "tcp", "docker"].includes(m.kind) ? m.kind : null;
    const target = str(m.target, 300);
    if (!kind || !target || !str(m.name, 60)) continue;
    if (kind === "http" && !isHttpUrl(target)) continue;
    if (kind === "tcp" && !/^[^\s:]+:\d{1,5}$/.test(target)) continue;
    out.monitors.push({
      id: id(m.id), name: str(m.name, 60), kind, target,
      intervalSec: Math.min(Math.max(parseInt(m.intervalSec, 10) || 60, 15), 3600),
    });
  }

  const a = input?.alerts || {};
  const oldA = existing?.alerts || {};
  out.alerts = {};
  for (const f of ALERT_FIELDS) {
    let v = str(a[f.key], 500);
    if (!v && f.secret && oldA[f.key] && !a[`${f.key}Clear`]) v = oldA[f.key];
    if (v && f.url && !isHttpUrl(v)) v = "";
    if (f.key === "haService" && v && !/^[a-z_]+\.[a-z0-9_]+$/.test(v)) v = "";
    if (f.key === "telegramChatId" && v && !/^-?\d+$|^@[\w]+$/.test(v)) v = "";
    out.alerts[f.key] = v;
  }
  out.alerts.failuresBeforeAlert = Math.min(Math.max(parseInt(a.failuresBeforeAlert, 10) || 2, 1), 10);
  return out;
}

// Client-safe view: secret values replaced by a boolean.
export function redact(doc) {
  const alerts = { ...(doc.alerts || {}) };
  for (const f of ALERT_FIELDS) {
    if (f.secret) {
      alerts[`${f.key}Set`] = Boolean(alerts[f.key]);
      delete alerts[f.key];
    }
  }
  return {
    ...doc,
    alerts,
    widgets: doc.widgets.map((w) => {
      const type = WIDGET_TYPES[w.type];
      const copy = { ...w };
      for (const f of type?.fields || []) {
        if (f.secret) {
          copy[`${f.key}Set`] = Boolean(w[f.key]);
          delete copy[f.key];
        }
      }
      return copy;
    }),
  };
}

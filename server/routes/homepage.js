import express from "express";
import { docker } from "../helpers/dockerUtils.js";
import {
  readHomepage, writeHomepage, sanitizeHomepage, redact, WIDGET_TYPES,
} from "../helpers/homepage.js";
import { getUptimeSummary } from "../helpers/uptime.js";
import { sendAlert, configuredChannels } from "../helpers/notify.js";
import { authenticateToken, requireAdmin } from "./auth.js";

const router = express.Router();

// Services declared with homepage-style labels on the container itself:
//   homepage.name / homepage.group / homepage.href / homepage.icon / homepage.description
async function discoverByLabels() {
  try {
    const list = await docker.listContainers({ all: true });
    return list
      .filter((c) => c.Labels?.["homepage.name"] || c.Labels?.["homepage.href"])
      .map((c) => ({
        id: c.Id,
        name: c.Labels["homepage.name"] || c.Names[0].replace(/^\//, ""),
        group: c.Labels["homepage.group"] || "Services",
        href: c.Labels["homepage.href"] || "",
        icon: c.Labels["homepage.icon"] || "",
        description: c.Labels["homepage.description"] || "",
        running: c.State === "running",
      }))
      .filter((s) => /^https?:\/\//.test(s.href));
  } catch {
    return [];
  }
}

router.get("/homepage", authenticateToken, async (req, res) => {
  const doc = redact(readHomepage());
  res.json({
    ...doc,
    uptime: getUptimeSummary(),
    discovered: await discoverByLabels(),
    widgetTypes: req.user.role === "Admin" ? WIDGET_TYPES : undefined,
  });
});

router.put("/homepage", authenticateToken, requireAdmin, (req, res) => {
  const next = sanitizeHomepage(req.body, readHomepage());
  writeHomepage(next);
  res.json(redact(next));
});

router.post("/homepage/alerts/test", authenticateToken, requireAdmin, async (req, res) => {
  const alerts = readHomepage().alerts || {};
  if (!configuredChannels(alerts).length) return res.status(400).json({ message: "Save at least one alert channel first." });
  res.json({ results: await sendAlert("Test alert", "Alerts from Homelab OS are working.", alerts) });
});

// ---- widgets: the server calls the app so keys never reach the browser ---
const cache = new Map();
const TTL = 15_000;

async function getJson(url, opts = {}, ms = 5000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

const base = (u) => u.replace(/\/+$/, "");
const speed = (b) => `${(b / 1048576).toFixed(1)} MB/s`;
const bytes = (n = 0) => {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
};

// WMO weather codes -> words
const WMO = { 0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Fog", 51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain", 71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Showers", 81: "Showers", 82: "Heavy showers", 85: "Snow showers", 86: "Snow showers", 95: "Thunderstorm", 96: "Thunderstorm, hail", 99: "Thunderstorm, hail" };

const FETCHERS = {
  async jellyfin(w) {
    const h = { headers: { "X-Emby-Token": w.apiKey } };
    const [counts, sessions] = await Promise.all([
      getJson(`${base(w.url)}/Items/Counts`, h),
      getJson(`${base(w.url)}/Sessions?ActiveWithinSeconds=90`, h),
    ]);
    const playing = sessions.filter((s) => s.NowPlayingItem).length;
    return [
      { label: "Movies", value: (counts.MovieCount || 0).toLocaleString() },
      { label: "Shows", value: (counts.SeriesCount || 0).toLocaleString() },
      { label: "Playing now", value: String(playing) },
    ];
  },
  async sonarr(w) {
    const h = { headers: { "X-Api-Key": w.apiKey } };
    const [series, queue, health] = await Promise.all([
      getJson(`${base(w.url)}/api/v3/series`, h),
      getJson(`${base(w.url)}/api/v3/queue?pageSize=1`, h),
      getJson(`${base(w.url)}/api/v3/health`, h),
    ]);
    return [
      { label: "Series", value: String(series.length) },
      { label: "Downloading", value: String(queue.totalRecords ?? 0) },
      { label: "Health", value: health.length ? `${health.length} issue${health.length > 1 ? "s" : ""}` : "OK" },
    ];
  },
  async radarr(w) {
    const h = { headers: { "X-Api-Key": w.apiKey } };
    const [movies, queue, health] = await Promise.all([
      getJson(`${base(w.url)}/api/v3/movie`, h),
      getJson(`${base(w.url)}/api/v3/queue?pageSize=1`, h),
      getJson(`${base(w.url)}/api/v3/health`, h),
    ]);
    return [
      { label: "Movies", value: String(movies.length) },
      { label: "Downloading", value: String(queue.totalRecords ?? 0) },
      { label: "Health", value: health.length ? `${health.length} issue${health.length > 1 ? "s" : ""}` : "OK" },
    ];
  },
  async weather(w) {
    const lat = Number(w.latitude), lon = Number(w.longitude);
    const d = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`, {}, 8000);
    const c = d.current;
    return [
      { label: "Now", value: `${Math.round(c.temperature_2m)}°C, ${WMO[c.weather_code] || "n/a"}` },
      { label: "Today", value: `${Math.round(d.daily.temperature_2m_min[0])}° to ${Math.round(d.daily.temperature_2m_max[0])}°` },
      { label: "Wind", value: `${Math.round(c.wind_speed_10m)} km/h` },
    ];
  },
  async adguard(w) {
    const auth = "Basic " + Buffer.from(`${w.username}:${w.password}`).toString("base64");
    const s = await getJson(`${base(w.url)}/control/stats`, { headers: { Authorization: auth } });
    const total = s.num_dns_queries || 0;
    const blocked = s.num_blocked_filtering || 0;
    return [
      { label: "Queries", value: total.toLocaleString() },
      { label: "Blocked", value: blocked.toLocaleString() },
      { label: "Block rate", value: total ? `${((blocked / total) * 100).toFixed(1)}%` : "0%" },
    ];
  },
  async qbittorrent(w) {
    const login = await fetch(`${base(w.url)}/api/v2/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: w.url },
      body: new URLSearchParams({ username: w.username, password: w.password }),
    });
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    if (!login.ok || !cookie) throw new Error("login failed");
    const h = { headers: { Cookie: cookie, Referer: w.url } };
    const info = await getJson(`${base(w.url)}/api/v2/transfer/info`, h);
    const torrents = await getJson(`${base(w.url)}/api/v2/torrents/info`, h);
    const active = torrents.filter((t) => ["downloading", "uploading", "stalledUP", "forcedUP", "forcedDL"].includes(t.state)).length;
    return [
      { label: "Down", value: speed(info.dl_info_speed || 0) },
      { label: "Up", value: speed(info.up_info_speed || 0) },
      { label: "Torrents", value: `${torrents.length} (${active} active)` },
    ];
  },
  async immich(w) {
    const h = { headers: { "x-api-key": w.apiKey } };
    const s = await getJson(`${base(w.url)}/api/server/statistics`, h);
    return [
      { label: "Photos", value: (s.photos || 0).toLocaleString() },
      { label: "Videos", value: (s.videos || 0).toLocaleString() },
      { label: "Library", value: bytes(s.usage || 0) },
    ];
  },
  async frigate(w) {
    const s = await getJson(`${base(w.url)}/api/stats`);
    const cams = Object.values(s.cameras || {});
    const inference = Object.values(s.detectors || {})[0]?.inference_speed;
    return [
      { label: "Cameras", value: String(cams.length) },
      { label: "Detect FPS", value: cams.map((c) => Math.round(c.detection_fps || 0)).join(" / ") || "0" },
      { label: "Inference", value: inference ? `${Math.round(inference)} ms` : "n/a" },
    ];
  },
  async homeassistant(w) {
    const states = await getJson(`${base(w.url)}/api/states`, { headers: { Authorization: `Bearer ${w.apiKey}` } }, 8000);
    const on = (d) => states.filter((e) => e.entity_id.startsWith(`${d}.`) && e.state === "on").length;
    return [
      { label: "Entities", value: String(states.length) },
      { label: "Lights on", value: String(on("light")) },
      { label: "Switches on", value: String(on("switch")) },
    ];
  },
};

router.get("/widgets/:id/data", authenticateToken, async (req, res) => {
  const w = readHomepage().widgets.find((x) => x.id === req.params.id);
  if (!w) return res.status(404).json({ message: "Widget not found" });
  const hit = cache.get(w.id);
  if (hit && Date.now() - hit.t < TTL) return res.json(hit.data);
  let data;
  try {
    data = { ok: true, items: await FETCHERS[w.type](w) };
  } catch (err) {
    data = { ok: false, error: err.name === "AbortError" ? "timeout" : err.message };
  }
  cache.set(w.id, { t: Date.now(), data });
  res.json(data);
});

export default router;

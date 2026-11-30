// "Activity" on Home: one line per app that has something real to say
// (a download speed, someone watching, requests waiting). An app only shows up
// once its container is running, and a quiet or unreachable app shows nothing
// at all, so there are no "Container Active" filler rows.
//
// Apps that need a key or login use the entry added under Settings > Overview >
// Widgets. Running apps that need one but have none are reported by
// getActivitySetup() so the settings page can offer to add them.
import { docker } from "./dockerUtils.js";
import { readHomepage } from "./homepage.js";

const TIMEOUT_MS = 2500;
const CACHE_MS = 8000;

const n = (v) => Number(v || 0).toLocaleString("en-US");
const mbps = (b) => `${(b / 1048576).toFixed(1)} MB/s`;
const bytes = (v = 0) => {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i ? 1 : 0)} ${u[i]}`;
};
const ago = (ts) => {
  const s = Math.floor(Date.now() / 1000 - ts);
  if (!(s >= 0)) return "";
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};
const plural = (count, one, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;

// "Anna watching Dune" / "3 watching: Dune, Andor…"
export function watching(items) {
  if (!items.length) return null;
  const mbps = (b) => `${(b / 1e6).toFixed(b >= 1e7 ? 0 : 1)} Mbps`;
  if (items.length === 1) {
    const [i] = items;
    const extra = [i.method, i.bitrate ? mbps(i.bitrate) : null].filter(Boolean).join(", ");
    const verb = i.paused ? "paused" : "watching";
    return `${i.user ? `${i.user} ${verb} ` : `${i.paused ? "Paused" : "Watching"} `}${i.title}${extra ? ` · ${extra}` : ""}`;
  }
  const titles = items.slice(0, 2).map((i) => i.title).join(", ");
  const total = items.reduce((a, i) => a + (i.bitrate || 0), 0);
  return `${items.length} watching: ${titles}${items.length > 2 ? "…" : ""}${total ? ` · ${mbps(total)}` : ""}`;
}

// ---- tiny HTTP client that finds the app's address ------------------------
async function once(url, { method = "GET", headers = {}, body } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { method, headers, body, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

function candidatesFor(container, provider, widget) {
  if (widget?.url) return [widget.url.replace(/\/+$/, "")];
  const out = [];
  const name = container.Names?.[0]?.replace(/^\//, "");
  for (const priv of provider.ports) {
    const pub = container.Ports?.find((p) => p.PrivatePort === priv && p.PublicPort)?.PublicPort;
    if (pub) for (const h of ["127.0.0.1", "172.17.0.1", "host.docker.internal"]) out.push(`http://${h}:${pub}`);
    if (name) out.push(`http://${name}:${priv}`);
    out.push(`http://127.0.0.1:${priv}`); // host-networked containers
  }
  return [...new Set(out)];
}

const found = new Map(); // container id -> base url that answered last time

function client(container, provider, widget) {
  const bases = candidatesFor(container, provider, widget);
  const remembered = found.get(container.Id);
  if (remembered && bases.includes(remembered)) bases.unshift(remembered);
  const order = [...new Set(bases)];

  // Tries each address until one answers. Any HTTP answer (even 401) ends the search.
  async function raw(path, opts = {}) {
    let lastErr = new Error("unreachable");
    for (const base of order) {
      let res;
      try {
        res = await once(base + path, { ...opts, headers: { Referer: base, ...(opts.headers || {}) } });
      } catch (e) {
        lastErr = e;
        continue;
      }
      found.set(container.Id, base);
      if (!res.ok && !(opts.accept || []).includes(res.status)) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return res;
    }
    throw lastErr;
  }
  const get = async (path, opts) => (await raw(path, opts)).json();
  return { raw, get, widget };
}

// ---- what each app can tell us ---------------------------------------------
const key = (header, value) => ({ headers: { [header]: value } });

const arr = (id, label, api, port) => ({
  id, label, match: new RegExp(id), exclude: /youtube|yt-|downloader/, ports: [port], widget: id, needs: "key",
  async run({ get, widget }) {
    const h = key("X-Api-Key", widget.apiKey);
    const [queue, missing, health] = await Promise.all([
      get(`/api/${api}/queue?pageSize=1`, h),
      get(`/api/${api}/wanted/missing?pageSize=1`, h),
      get(`/api/${api}/health`, h),
    ]);
    const parts = [];
    if (queue.totalRecords > 0) parts.push(`${n(queue.totalRecords)} downloading`);
    if (missing.totalRecords > 0) parts.push(`${n(missing.totalRecords)} missing`);
    if (Array.isArray(health) && health.length) parts.push(plural(health.length, "health issue"));
    const detail = parts.join(" · ") || null;
    // "Missing" is a long-standing to-do, not news; a download or a health problem is.
    return detail && { detail, hot: queue.totalRecords > 0 || (Array.isArray(health) && health.length > 0) };
  },
});

const torrentLine = ({ down = 0, up = 0, downloading = 0, seeding = 0, total = 0 }) => {
  const parts = [];
  if (down > 0) parts.push(`↓ ${mbps(down)}`);
  if (up > 0) parts.push(`↑ ${mbps(up)}`);
  if (downloading > 0) parts.push(`${n(downloading)} downloading`);
  if (seeding > 0) parts.push(`${n(seeding)} seeding`);
  if (parts.length) return parts.join(" · ");
  return total > 0 ? `Idle · ${plural(total, "torrent")}` : null;
};

// How long a detection counts as news.
const RECENT_SEC = 15 * 60;

export const PROVIDERS = [
  {
    id: "frigate", label: "Frigate", match: /frigate/, ports: [5000], widget: "frigate", needs: null,
    async run({ get }) {
      const events = await get("/api/events?limit=1");
      const e = Array.isArray(events) && events[0];
      if (!e) return null;
      const when = ago(e.start_time);
      const detail = `${e.label || "motion"} (${e.camera || "camera"})${when ? ` • ${when}` : ""}`;
      return { detail, hot: Date.now() / 1000 - Number(e.start_time) < RECENT_SEC };
    },
  },
  {
    id: "qbittorrent", label: "qBittorrent", match: /qbittorrent|qbit/, ports: [8080], widget: "qbittorrent", needs: "login",
    async run({ get, raw, widget }) {
      let headers = {};
      if (widget?.username) {
        const r = await raw("/api/v2/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ username: widget.username, password: widget.password || "" }),
        });
        const cookie = r.headers.get("set-cookie")?.split(";")[0];
        if (!cookie) throw Object.assign(new Error("login failed"), { status: 401 });
        headers = { Cookie: cookie };
      }
      const [info, torrents] = await Promise.all([
        get("/api/v2/transfer/info", { headers }),
        get("/api/v2/torrents/info", { headers }),
      ]);
      const is = (states) => torrents.filter((t) => states.includes(t.state)).length;
      const downloading = is(["downloading", "forcedDL", "metaDL", "stalledDL", "queuedDL"]);
      const detail = torrentLine({
        down: info.dl_info_speed, up: info.up_info_speed, total: torrents.length,
        downloading,
        seeding: is(["uploading", "forcedUP", "stalledUP", "queuedUP"]),
      });
      return detail && { detail, hot: downloading > 0 || info.dl_info_speed > 0 || info.up_info_speed > 0 };
    },
  },
  {
    id: "transmission", label: "Transmission", match: /transmission/, ports: [9091], widget: null, needs: null,
    async run({ raw }) {
      const body = JSON.stringify({ method: "session-stats" });
      let r = await raw("/transmission/rpc", { method: "POST", body, accept: [409] });
      if (r.status === 409) {
        r = await raw("/transmission/rpc", { method: "POST", body, headers: { "X-Transmission-Session-Id": r.headers.get("x-transmission-session-id") || "" } });
      }
      const a = (await r.json()).arguments || {};
      const detail = torrentLine({ down: a.downloadSpeed, up: a.uploadSpeed, downloading: a.activeTorrentCount, total: a.torrentCount });
      return detail && { detail, hot: a.activeTorrentCount > 0 || a.downloadSpeed > 0 || a.uploadSpeed > 0 };
    },
  },
  {
    id: "sabnzbd", label: "SABnzbd", live: true, match: /sabnzbd/, ports: [8080], widget: "sabnzbd", needs: "key",
    async run({ get, widget }) {
      const q = (await get(`/api?mode=queue&output=json&apikey=${encodeURIComponent(widget.apiKey)}`)).queue || {};
      const parts = [];
      if (q.noofslots > 0) parts.push(`${n(q.noofslots)} in queue`);
      if (Number(q.kbpersec) > 0) parts.push(`↓ ${mbps(Number(q.kbpersec) * 1024)}`);
      return parts.join(" · ") || null;
    },
  },
  {
    id: "metube", label: "MeTube", live: true, match: /metube/, ports: [8081], widget: null, needs: null,
    async run({ get }) {
      const h = await get("/history");
      const active = (h.queue?.length || 0) + (h.pending?.length || 0);
      return active > 0 ? `${n(active)} downloading` : null;
    },
  },
  arr("sonarr", "Sonarr", "v3", 8989),
  arr("radarr", "Radarr", "v3", 7878),
  arr("lidarr", "Lidarr", "v1", 8686),
  {
    id: "ytdl", label: "Lidarr YT Downloader", live: true, match: /lidarr.*(youtube|yt|downloader)|lidarr-downloader/, ports: [5005, 5000], widget: null, needs: null,
    async run({ get }) {
      const [stats, sync] = await Promise.all([get("/api/stats"), get("/api/sync/status").catch(() => null)]);
      if (sync?.status === "running") return `Syncing (${n(sync.synced_records)}/${n(sync.total_records)})`;
      return stats.in_queue > 0 ? `${n(stats.in_queue)} in queue` : null;
    },
  },
  {
    id: "jellyfin", label: "Jellyfin", live: true, match: /jellyfin/, ports: [8096], widget: "jellyfin", needs: "key",
    async run({ get, widget }) {
      const sessions = await get("/Sessions?ActiveWithinSeconds=90", key("X-Emby-Token", widget.apiKey));
      const METHOD = { DirectPlay: "direct play", DirectStream: "direct stream", Transcode: "transcoding" };
      return watching(sessions.filter((s) => s.NowPlayingItem).map((s) => ({
        user: s.UserName,
        title: s.NowPlayingItem.SeriesName || s.NowPlayingItem.Name,
        method: METHOD[s.PlayState?.PlayMethod],
        bitrate: s.TranscodingInfo?.Bitrate || s.NowPlayingItem.Bitrate || 0,
        paused: s.PlayState?.IsPaused === true,
      })));
    },
  },
  {
    id: "plex", label: "Plex", live: true, match: /plex/, exclude: /tautulli|overseerr|plexamp/, ports: [32400], widget: "plex", needs: "key",
    async run({ get, widget }) {
      const d = await get("/status/sessions", { headers: { "X-Plex-Token": widget.apiKey, Accept: "application/json" } });
      return watching((d.MediaContainer?.Metadata || []).map((m) => ({ user: m.User?.title, title: m.grandparentTitle || m.title })));
    },
  },
  {
    id: "tautulli", label: "Tautulli", live: true, match: /tautulli/, ports: [8181], widget: "tautulli", needs: "key",
    async run({ get, widget }) {
      const d = (await get(`/api/v2?apikey=${encodeURIComponent(widget.apiKey)}&cmd=get_activity`)).response?.data || {};
      return watching((d.sessions || []).map((s) => ({ user: s.friendly_name, title: s.full_title })));
    },
  },
  {
    id: "overseerr", label: "Overseerr", live: true, match: /overseerr|jellyseerr/, ports: [5055], widget: "overseerr", needs: "key",
    async run({ get, widget }) {
      const c = await get("/api/v1/request/count", key("X-Api-Key", widget.apiKey));
      const parts = [];
      if (c.pending > 0) parts.push(`${n(c.pending)} waiting for approval`);
      if (c.processing > 0) parts.push(`${n(c.processing)} processing`);
      return parts.join(" · ") || null;
    },
  },
  {
    id: "adguard", label: "AdGuard Home", match: /adguard/, ports: [80, 3000], widget: "adguard", needs: "key",
    async run({ get, widget }) {
      const auth = "Basic " + Buffer.from(`${widget.username}:${widget.password}`).toString("base64");
      const s = await get("/control/stats", { headers: { Authorization: auth } });
      const total = s.num_dns_queries || 0;
      if (!total) return null;
      return `${n(total)} queries · ${(((s.num_blocked_filtering || 0) / total) * 100).toFixed(1)}% blocked`;
    },
  },
  {
    id: "immich", label: "Immich", match: /immich/, exclude: /postgres|redis|valkey|machine-learning|ml$/, ports: [2283], widget: "immich", needs: "key",
    async run({ get, widget }) {
      const s = await get("/api/server/statistics", key("x-api-key", widget.apiKey));
      return `${n(s.photos)} photos · ${n(s.videos)} videos · ${bytes(s.usage)}`;
    },
  },
  {
    id: "homeassistant", label: "Home Assistant", match: /home-?assistant/, ports: [8123], widget: "homeassistant", needs: "key",
    async run({ get, widget }) {
      const states = await get("/api/states", key("Authorization", `Bearer ${widget.apiKey}`));
      const on = (d) => states.filter((e) => e.entity_id.startsWith(`${d}.`) && e.state === "on").length;
      const parts = [`${n(states.length)} entities`];
      if (on("light") > 0) parts.push(`${plural(on("light"), "light")} on`);
      return parts.join(" · ");
    },
  },
];

const hasCredentials = (p, w) => {
  if (!w) return false;
  if (p.id === "adguard") return Boolean(w.username);
  if (p.needs === "login") return true; // qBittorrent can work without one
  return Boolean(w.apiKey || w.username);
};

async function compute(list, widgets) {
  const rows = {};
  const setup = [];
  const running = list.filter((c) => c.State === "running");

  await Promise.all(PROVIDERS.map(async (p) => {
    const c = running.find((x) => {
      const text = `${(x.Names || []).join(" ")} ${x.Image || ""}`.toLowerCase();
      return p.match.test(text) && !(p.exclude && p.exclude.test(text));
    });
    if (!c) return; // not installed or not running: stays hidden

    const widget = p.widget ? widgets.find((w) => w.type === p.widget) : null;
    if (p.needs === "key" && !hasCredentials(p, widget)) {
      setup.push({ type: p.widget, label: p.label });
      return;
    }
    try {
      const out = await p.run({ ...client(c, p, widget), widget });
      const detail = typeof out === "string" ? out : out?.detail;
      const hot = typeof out === "object" && out ? !!out.hot : p.live === true;
      if (detail) rows[p.id] = { label: p.label, detail, status: "online", hot, container: c.Names?.[0]?.replace(/^\//, "") || "" };
    } catch (err) {
      if (p.needs && (err.status === 401 || err.status === 403)) setup.push({ type: p.widget, label: p.label });
      // anything else: unreachable, so no row
    }
  }));

  return { rows, setup: setup.sort((a, b) => a.label.localeCompare(b.label)) };
}

let cache = { t: 0, value: null, pending: null };

export async function getActivitySnapshot({ list, widgets, fresh = false } = {}) {
  if (!fresh && cache.value && Date.now() - cache.t < CACHE_MS) return cache.value;
  if (!fresh && cache.pending) return cache.pending;
  const job = (async () => {
    let containers = list;
    if (!containers) {
      try { containers = await docker.listContainers({ all: true }); } catch { containers = []; }
    }
    const value = await compute(containers, widgets || readHomepage().widgets || []);
    cache = { t: Date.now(), value, pending: null };
    return value;
  })();
  if (!fresh) cache.pending = job;
  return job;
}

// Rows for the Home page, keyed by app.
export const getServicesTelemetry = async () => (await getActivitySnapshot()).rows;
// Running apps that could show activity once a key is added.
export const getActivitySetup = async () => (await getActivitySnapshot()).setup;

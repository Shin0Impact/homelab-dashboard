import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { getActivitySnapshot, watching } from "../helpers/appActivity.js";

// A fake "apps" server: each path returns what the real app would.
let srv, port, hits;
before(async () => {
  hits = [];
  srv = http.createServer((req, res) => {
    hits.push(`${req.method} ${req.url}`);
    const json = (o, code = 200, h = {}) => { res.writeHead(code, { "Content-Type": "application/json", ...h }); res.end(JSON.stringify(o)); };
    const u = req.url;
    if (u.startsWith("/api/v3/queue")) return req.headers["x-api-key"] === "good" ? json({ totalRecords: 2 }) : json({}, 401);
    if (u.startsWith("/api/v3/wanted/missing")) return json({ totalRecords: 14 });
    if (u.startsWith("/api/v3/health")) return json([]);
    if (u.startsWith("/api/v2/transfer/info")) return json({ dl_info_speed: 3 * 1048576, up_info_speed: 0 });
    if (u.startsWith("/api/v2/torrents/info")) return json([{ state: "downloading" }, { state: "uploading" }, { state: "pausedUP" }]);
    if (u.startsWith("/Sessions")) return json([{ UserName: "Anna", NowPlayingItem: { Name: "Pilot", SeriesName: "Andor", Bitrate: 18000000 }, PlayState: { PlayMethod: "DirectPlay" } }, { UserName: "Sam", NowPlayingItem: { Name: "Heat" }, PlayState: { IsPaused: true } }]);
    if (u.startsWith("/api/events")) return json([{ label: "person", camera: "porch", start_time: Date.now() / 1000 - 120 }]);
    if (u.startsWith("/transmission/rpc")) {
      if (req.headers["x-transmission-session-id"] !== "abc") return json({}, 409, { "X-Transmission-Session-Id": "abc" });
      return json({ arguments: { activeTorrentCount: 1, downloadSpeed: 0, uploadSpeed: 2097152, torrentCount: 4 } });
    }
    if (u.startsWith("/history")) return json({ queue: [], pending: [], done: [{}] });
    if (u.startsWith("/api/v1/request/count")) return json({ pending: 0, processing: 0 });
    json({}, 404);
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  port = srv.address().port;
});
after(() => srv.close());

const box = (name, image, priv) => ({ Id: name, Names: [`/${name}`], Image: image, State: "running", Ports: [{ PrivatePort: priv, PublicPort: port }] });
const run = (list, widgets = []) => getActivitySnapshot({ list, widgets, fresh: true });

test("shows real numbers for running apps and nothing for quiet ones", async () => {
  const { rows } = await run(
    [box("sonarr", "lscr.io/linuxserver/sonarr", 8989), box("qbittorrent", "lscr.io/linuxserver/qbittorrent", 8080),
     box("frigate", "ghcr.io/blakeblackshear/frigate", 5000), box("metube", "ghcr.io/alexta69/metube", 8081)],
    [{ type: "sonarr", apiKey: "good" }],
  );
  assert.equal(rows.sonarr.detail, "2 downloading · 14 missing");
  assert.equal(rows.qbittorrent.detail, "↓ 3.0 MB/s · 1 downloading · 1 seeding");
  assert.match(rows.frigate.detail, /^person \(porch\) • 2m ago$/);
  assert.equal(rows.metube, undefined, "nothing downloading -> hidden");
});

test("stopped or missing apps never appear, and nothing says just 'Active'", async () => {
  const stopped = { ...box("sonarr", "lscr.io/linuxserver/sonarr", 8989), State: "exited" };
  const { rows, setup } = await run([stopped], [{ type: "sonarr", apiKey: "good" }]);
  assert.deepEqual(rows, {});
  assert.deepEqual(setup, []);
  const all = await run([box("sonarr", "x/sonarr", 8989), box("frigate", "x/frigate", 5000)], [{ type: "sonarr", apiKey: "good" }]);
  for (const r of Object.values(all.rows)) assert.doesNotMatch(r.detail, /^(Container Active|Offline|Online)$/);
});

test("apps that need a key are offered for setup, not shown", async () => {
  const { rows, setup } = await run([box("jellyfin", "jellyfin/jellyfin", 8096), box("radarr", "x/radarr", 7878)], []);
  assert.deepEqual(rows, {});
  assert.deepEqual(setup.map((s) => s.type), ["jellyfin", "radarr"]);
  const wrong = await run([box("sonarr", "x/sonarr", 8989)], [{ type: "sonarr", apiKey: "bad" }]);
  assert.deepEqual(wrong.setup.map((s) => s.type), ["sonarr"], "a rejected key asks for setup again");
});

test("who is watching, Transmission's session handshake, empty request lists", async () => {
  const { rows } = await run(
    [box("jellyfin", "jellyfin/jellyfin", 8096), box("transmission", "lscr.io/linuxserver/transmission", 9091), box("overseerr", "sctx/overseerr", 5055)],
    [{ type: "jellyfin", apiKey: "k" }, { type: "overseerr", apiKey: "k" }],
  );
  assert.match(rows.jellyfin.detail, /^2 watching: Andor, Heat · 18 Mbps$/);
  assert.equal(rows.transmission.detail, "↑ 2.0 MB/s · 1 downloading");
  assert.equal(rows.overseerr, undefined);
});

test("database and helper containers of an app are not mistaken for the app", async () => {
  const { rows, setup } = await run([box("immich_postgres", "tensorchord/pgvecto-rs", 5432), box("immich_redis", "redis:7", 6379), box("lidarr-youtube-downloader", "x/lidarr-downloader", 5005)], []);
  assert.deepEqual(rows, {});
  assert.deepEqual(setup, []);
});

test("rows say which container they belong to and whether it is news", async () => {
  const { rows } = await run(
    [box("jellyfin", "jellyfin/jellyfin", 8096), box("transmission", "lscr.io/linuxserver/transmission", 9091), box("frigate", "ghcr.io/blakeblackshear/frigate", 5000)],
    [{ type: "jellyfin", apiKey: "k" }],
  );
  assert.equal(rows.jellyfin.hot, true, "someone watching");
  assert.equal(rows.jellyfin.container, "jellyfin");
  assert.equal(rows.transmission.hot, true, "an active upload");
  assert.equal(rows.frigate.hot, true, "a 2 minute old detection is recent");
});

test("a paused session says paused", () => {
  assert.equal(watching([{ user: "Sam", title: "Heat", paused: true }]), "Sam paused Heat");
  assert.equal(watching([{ title: "Heat", paused: true }]), "Paused Heat");
  assert.equal(watching([{ user: "Sam", title: "Heat", method: "direct play", bitrate: 18e6 }]), "Sam watching Heat · direct play, 18 Mbps");
});

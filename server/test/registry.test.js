import { test } from "node:test";
import assert from "node:assert/strict";
import { parseImageRef, parseChallenge, checkImage } from "../helpers/registry.js";

test("parses image references", () => {
  assert.deepEqual(parseImageRef("nginx"), { registry: "docker.io", repo: "library/nginx", tag: "latest", host: "registry-1.docker.io" });
  assert.equal(parseImageRef("jellyfin/jellyfin:10.9").repo, "jellyfin/jellyfin");
  const l = parseImageRef("lscr.io/linuxserver/qbittorrent:latest");
  assert.equal(l.host, "lscr.io");
  assert.equal(l.repo, "linuxserver/qbittorrent");
  assert.equal(parseImageRef("localhost:5000/app:dev").registry, "localhost:5000");
  assert.equal(parseImageRef("ghcr.io/x/y@sha256:abc").tag, "latest");
});

test("parses bearer challenges", () => {
  const c = parseChallenge('Bearer realm="https://auth.docker.io/token",service="registry.docker.io",scope="repository:library/nginx:pull"');
  assert.equal(c.realm, "https://auth.docker.io/token");
  assert.equal(c.service, "registry.docker.io");
  assert.equal(parseChallenge("Basic realm=x"), null);
});

// A fake registry: first HEAD gets 401, then a token, then the digest.
const fakeFetch = (digest) => async (url, opts = {}) => {
  const h = (map) => ({ get: (k) => map[k.toLowerCase()] ?? null });
  if (url.startsWith("https://auth.example/token")) return { ok: true, status: 200, json: async () => ({ token: "t" }) };
  if (!opts.headers?.Authorization) return { ok: false, status: 401, headers: h({ "www-authenticate": 'Bearer realm="https://auth.example/token",service="s"' }) };
  return { ok: true, status: 200, headers: h({ "docker-content-digest": digest }) };
};

test("detects current vs update through a token flow", async () => {
  const local = ["lscr.io/linuxserver/qbittorrent@sha256:aaa"];
  assert.equal((await checkImage("lscr.io/linuxserver/qbittorrent:latest", local, fakeFetch("sha256:aaa"))).status, "current");
  const upd = await checkImage("lscr.io/linuxserver/qbittorrent:latest", local, fakeFetch("sha256:bbb"));
  assert.equal(upd.status, "update");
  assert.equal(upd.remote, "sha256:bbb");
});

test("locally built images and registry errors are reported, not guessed", async () => {
  assert.equal((await checkImage("homelab-dashboard:local", [], fakeFetch("x"))).status, "local");
  const bad = await checkImage("a/b:latest", ["a/b@sha256:1"], async () => ({ ok: false, status: 500, headers: { get: () => null } }));
  assert.equal(bad.status, "unknown");
});

test("digest-pinned images never report an update", async () => {
  const { checkImage } = await import("../helpers/registry.js");
  const r = await checkImage("ghcr.io/immich-app/postgres:14-vectorchord0.4.3-pgvectors0.2.0@sha256:abc", ["ghcr.io/immich-app/postgres@sha256:abc"], async () => { throw new Error("should not call the registry"); });
  assert.equal(r.status, "local");
});

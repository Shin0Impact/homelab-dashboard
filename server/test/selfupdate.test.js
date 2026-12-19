import { test } from "node:test";
import assert from "node:assert/strict";
import { detectMode, repoFromCompose, buildScript, applyScript, tidyLeftovers, latestCommit, resetCommitCache } from "../helpers/selfUpdate.js";

test("detects build vs pull from the compose file", () => {
  assert.equal(detectMode("services:\n  a:\n    build:\n      context: https://github.com/o/r.git#revamp\n"), "build");
  assert.equal(detectMode("services:\n  a:\n    image: ghcr.io/o/r:latest\n"), "pull");
});

test("finds the GitHub repo and branch in a git build context", () => {
  assert.deepEqual(repoFromCompose("context: https://github.com/Shin0Impact/homelab-dashboard.git#revamp\n"), { owner: "Shin0Impact", repo: "homelab-dashboard", branch: "revamp" });
  assert.equal(repoFromCompose("image: nginx"), null);
});

test("the helper script builds first and only then recreates; quotes odd paths", () => {
  const s = buildScript({ mode: "build", project: "homelab-dashboard", file: "/opt/stacks/it's/compose.yaml", service: "homelab-dashboard", logFile: "/opt/stacks/x/.self-update.log" });
  assert.match(s, /build --no-cache 'homelab-dashboard' && docker compose .* up -d --force-recreate/);
  assert.match(s, /it'\\''s/);
  assert.match(s, /FAILED, the running version was left alone/);
  assert.match(buildScript({ mode: "pull", project: "p", file: "/f.yaml", service: "s", logFile: "/l" }), / pull 's' &&/);
});

test("stopped leftovers from an interrupted recreate are removed before the update runs", () => {
  const t = tidyLeftovers("homelab-dashboard");
  assert.match(t, /label=com\.docker\.compose\.project=homelab-dashboard/);
  assert.match(t, /status=exited/);
  assert.match(t, /\^\[0-9a-f\]\{12\}_/);
  assert.doesNotMatch(t, /status=running/);
  const s = buildScript({ mode: "build", project: "homelab-dashboard", file: "/f.yaml", service: "s", logFile: "/l" });
  assert.ok(s.indexOf("removed leftover container") < s.indexOf("build --no-cache"));
  assert.match(applyScript({ project: "p", file: "/f.yaml", service: "s", logFile: "/l" }), /removed leftover container/);
});

test("locateComposeFile prefers the label, then falls back to the stacks folder", async () => {
  const { locateComposeFile } = await import("../helpers/selfUpdate.js");
  const has = (set) => (f) => set.includes(f);
  assert.equal(locateComposeFile("/a/compose.yaml", "/opt/stacks", "x", has(["/a/compose.yaml"])), "/a/compose.yaml");
  assert.equal(locateComposeFile("", "/opt/stacks", "x", has(["/opt/stacks/x/compose.yml"])), "/opt/stacks/x/compose.yml");
  assert.equal(locateComposeFile("/gone/compose.yaml", "/opt/stacks", "x", has(["/opt/stacks/x/compose.yaml"])), "/opt/stacks/x/compose.yaml");
  assert.equal(locateComposeFile("", "/opt/stacks", "x", has([])), "");
});

const reply = (status, body, headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => headers[k.toLowerCase()] }, json: async () => body });

test("commit checks are cached, and a rate limit explains itself", async () => {
  resetCommitCache();
  const repo = { owner: "o", repo: "r", branch: "main" };
  let calls = 0;
  const ok = async () => { calls++; return reply(200, { sha: "abc" }, { etag: "e1" }); };
  await latestCommit(repo, ok);
  await latestCommit(repo, ok);
  assert.equal(calls, 1);

  // "Check now" asks again, and sends the saved ETag so an unchanged answer is a cheap 304.
  const seen = [];
  const again = async (_u, o) => { seen.push(o.headers["If-None-Match"]); return reply(304, {}, {}); };
  const j = await latestCommit(repo, again, true);
  assert.deepEqual(seen, ["e1"]);
  assert.equal(j.sha, "abc");

  resetCommitCache();
  const limited = async () => reply(403, {}, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 600) });
  await assert.rejects(() => latestCommit(repo, limited), /limiting requests/);
});

test("applyScript restores the previous compose file when the new one fails", async () => {
  const { applyScript } = await import("../helpers/selfUpdate.js");
  const s = applyScript({ project: "homelab-dashboard", file: "/opt/stacks/homelab-dashboard/compose.yaml", service: "homelab-dashboard", logFile: "/opt/stacks/homelab-dashboard/.self-update.log" });
  assert.match(s, /up -d --force-recreate 'homelab-dashboard'/);
  assert.match(s, /cp '\/opt\/stacks\/homelab-dashboard\/compose.yaml.prev' '\/opt\/stacks\/homelab-dashboard\/compose.yaml'/);
  assert.ok(!/build|pull/.test(s), "applying a compose edit must not rebuild or pull");
});

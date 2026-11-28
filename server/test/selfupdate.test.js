import { test } from "node:test";
import assert from "node:assert/strict";
import { detectMode, repoFromCompose, buildScript } from "../helpers/selfUpdate.js";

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

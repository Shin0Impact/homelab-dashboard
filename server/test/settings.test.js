import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { boot } from "./boot.js";

let S;
before(async () => { S = await boot(); });
after(() => S?.stop());

test("theme and accent are shared settings, readable without signing in", async () => {
  const put = await S.put("/settings", { theme: "light", accent: "violet" });
  assert.equal(put.status, 200);
  const r = await fetch(S.base + "/settings"); // no token: the login screen needs it too
  const s = await r.json();
  assert.equal(s.theme, "light");
  assert.equal(s.accent, "violet");
});

test("rejects an accent that is not a plain id", async () => {
  await S.put("/settings", { accent: "../../x" });
  const s = await (await fetch(S.base + "/settings")).json();
  assert.equal(s.accent, "violet");
});

test("optional features start off and the GitHub token is write-only", async () => {
  const fresh = await boot({}, {});
  try {
    const s = await (await fetch(fresh.base + "/settings")).json();
    assert.deepEqual(s.features, { hostfs: false, hostfsWrite: false, ssh: false, lan: false, mountwatch: false, storagecheck: false, ups: false });
    assert.equal((await fetch(fresh.base + "/settings/system")).status, 401);
    assert.deepEqual(await (await fresh.call("/settings/system")).json(), { hostfsMount: null });
    assert.equal((await fresh.call("/network/lan")).status, 403);
    assert.equal((await fresh.call("/storage-watch")).status, 403);
    assert.equal((await fresh.call("/storage-alert")).status, 403);
    assert.equal((await fresh.put("/settings/github-token", { token: "ghp_abc123" })).status, 200);
    const got = await (await fresh.call("/settings/github-token")).json();
    assert.deepEqual(got, { set: true });
    assert.equal((await fresh.put("/settings/github-token", { token: "has space" })).status, 400);
    assert.deepEqual(await (await fresh.put("/settings/github-token", { token: "" })).json(), { set: false });
  } finally {
    fresh.stop();
  }
});

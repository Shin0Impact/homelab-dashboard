import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { boot } from "./boot.js";
import { describe } from "../helpers/audit.js";

let S;
before(async () => { S = await boot(); });
after(() => S?.stop());

test("describe(): maps changes to readable text and skips reads", () => {
  assert.equal(describe("GET", "/api/stacks", 200), null);
  assert.equal(describe("POST", "/api/stacks/plex/update", 200).text, 'Stack "plex": update');
  assert.equal(describe("POST", "/api/stacks/plex/update", 500), null, "failures are not logged as actions");
  assert.match(describe("POST", "/api/login", 401, { username: "bob", password: "secret" }).text, /Failed sign-in for "bob"/);
  assert.ok(!JSON.stringify(describe("POST", "/api/login", 401, { username: "bob", password: "secret" })).includes("secret"));
});

test("activity log records sign-ins, failed sign-ins and changes, newest first", async () => {
  await fetch(`${S.base}/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "tester", password: "wrong-password-123" }) });
  await S.post("/files/mkdir", { root: 0, path: "/", name: "newdir" });
  await new Promise((r) => setTimeout(r, 300));
  const log = await (await S.call("/activity?limit=20")).json();
  assert.ok(log.length >= 3);
  assert.ok(log[0].t >= log.at(-1).t, "newest first");
  assert.ok(log.some((e) => e.failed && /Failed sign-in/.test(e.text)));
  assert.ok(log.some((e) => /Created folder: newdir/.test(e.text) && e.user === "tester"));
  assert.ok(log.some((e) => e.text === "Created the first admin account"));
  assert.ok(!JSON.stringify(log).includes("Passw0rd"), "passwords never logged");
});

test("activity is admin only and filterable", async () => {
  const none = await fetch(`${S.base}/activity`);
  assert.equal(none.status, 401);
  const filtered = await (await S.call("/activity?q=folder")).json();
  assert.ok(filtered.every((e) => /folder/i.test(e.text)));
});

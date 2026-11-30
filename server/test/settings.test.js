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

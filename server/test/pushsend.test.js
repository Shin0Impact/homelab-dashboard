import { test } from "node:test";
import assert from "node:assert/strict";
import { sendPush, addSub, removeSub, readSubs } from "../helpers/push.js";

test("dead subscriptions (410) are removed, working ones kept", async () => {
  addSub({ endpoint: "https://good.example/1", keys: { p256dh: "p", auth: "a" } }, "t");
  addSub({ endpoint: "https://gone.example/2", keys: { p256dh: "p", auth: "a" } }, "t");
  const fake = async (s) => { if (s.endpoint.includes("gone")) throw Object.assign(new Error("gone"), { statusCode: 410 }); };
  const r = await sendPush("Down", "Plex is not responding", fake);
  assert.deepEqual(r.map((x) => x.ok).sort(), [false, true]);
  assert.deepEqual(readSubs().map((s) => s.endpoint), ["https://good.example/1"]);
  removeSub("https://good.example/1"); // leave the real data folder as we found it
});

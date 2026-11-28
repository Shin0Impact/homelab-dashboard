import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { boot } from "./boot.js";

let S;
before(async () => { S = await boot(); });
after(() => S?.stop());

const sub = (n = 1) => ({ endpoint: `https://push.example.com/send/${n}`, keys: { p256dh: "BNc" + "x".repeat(60), auth: "a".repeat(22) } });

test("VAPID public key is stable and admin only", async () => {
  const a = await (await S.call("/push/key")).json();
  const b = await (await S.call("/push/key")).json();
  assert.ok(a.key.length > 60);
  assert.equal(a.key, b.key);
  assert.equal((await fetch(`${S.base}/push/key`)).status, 401);
});

test("subscriptions are validated and replace by endpoint", async () => {
  assert.equal((await S.post("/push/subscribe", { endpoint: "http://insecure.example/x", keys: {} })).status, 400);
  assert.equal((await S.post("/push/subscribe", sub(1))).status, 201);
  assert.equal((await (await S.post("/push/subscribe", sub(1))).json()).devices, 1, "same endpoint is not duplicated");
  assert.equal((await (await S.post("/push/subscribe", sub(2))).json()).devices, 2);
  assert.equal((await (await S.post("/push/unsubscribe", { endpoint: sub(2).endpoint })).json()).devices, 1);
});

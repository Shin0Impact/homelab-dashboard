import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { boot } from "./boot.js";

let S, hook, received = [];

before(async () => {
  hook = http.createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => { received.push(JSON.parse(b)); res.end("ok"); });
  });
  await new Promise((r) => hook.listen(0, "127.0.0.1", r));
  S = await boot();
});
after(() => { S?.stop(); hook?.close(); });

const hookUrl = () => `http://127.0.0.1:${hook.address().port}/h`;

test("alert secrets are saved but never returned to the browser", async () => {
  const r = await S.put("/homepage", { alerts: { webhookUrl: hookUrl(), telegramToken: "123:secret", telegramChatId: "42" } });
  const doc = await r.json();
  assert.equal(doc.alerts.webhookUrlSet, true);
  assert.equal(doc.alerts.telegramTokenSet, true);
  assert.equal(doc.alerts.webhookUrl, undefined);
  assert.equal(doc.alerts.telegramToken, undefined);
  assert.equal(doc.alerts.telegramChatId, "42");
  // Saving again with blank secrets keeps them.
  const again = await (await S.put("/homepage", { alerts: { telegramChatId: "42" } })).json();
  assert.equal(again.alerts.webhookUrlSet, true);
});

test("test button posts to the webhook", async () => {
  // Telegram is unreachable in tests; only the webhook result matters.
  const r = await S.post("/homepage/alerts/test", {});
  const { results } = await r.json();
  assert.equal(results.find((x) => x.channel === "Webhook").ok, true);
  assert.ok(received.some((m) => m.title === "Test alert"));
  const tg = results.find((x) => x.channel === "Telegram");
  assert.ok(!JSON.stringify(tg).includes("123:secret"), "token is never echoed in errors");
});

test("a monitor that stays down triggers one alert", async () => {
  received = [];
  await S.put("/homepage", {
    alerts: { webhookUrl: hookUrl(), failuresBeforeAlert: 1 },
    monitors: [{ name: "Dead service", kind: "tcp", target: "127.0.0.1:9", intervalSec: 15 }],
  });
  for (let i = 0; i < 40 && !received.some((m) => m.title === "Down"); i++) await new Promise((r) => setTimeout(r, 500));
  const downs = received.filter((m) => m.title === "Down");
  assert.equal(downs.length, 1);
  assert.match(downs[0].message, /Dead service/);
});

test("widget catalogue: weather needs coordinates, not a URL; bad ones are dropped", async () => {
  const r = await S.put("/homepage", {
    widgets: [
      { type: "weather", name: "Home", latitude: "32.7", longitude: "35.3" },
      { type: "weather", name: "Bad", latitude: "999", longitude: "1" },
      { type: "radarr", name: "R", url: "http://127.0.0.1:7878", apiKey: "k" },
      { type: "radarr", name: "NoUrl", url: "javascript:alert(1)", apiKey: "k" },
    ],
  });
  const doc = await r.json();
  assert.deepEqual(doc.widgets.map((w) => w.name), ["Home", "R"]);
  assert.equal(doc.widgets[1].apiKey, undefined);
  assert.equal(doc.widgets[1].apiKeySet, true);
});

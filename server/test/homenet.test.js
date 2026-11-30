import { test } from "node:test";
import assert from "node:assert/strict";
import { pickHost, swapUrl, cleanHost, appUrl } from "../../src/lib/homeNetworkCore.js";

const on = { enabled: true, home: "192.168.1.10", away: "server.tailnet.ts.net" };

test("links follow where you are, and do nothing when switched off or unconfigured", () => {
  assert.equal(pickHost(on, "home", "server.tailnet.ts.net"), "192.168.1.10");
  assert.equal(pickHost(on, "away", "192.168.1.10"), "server.tailnet.ts.net");
  assert.equal(pickHost(on, "unknown", "192.168.1.10"), "192.168.1.10");
  assert.equal(pickHost({ ...on, enabled: false }, "home", "x.ts.net"), "x.ts.net");
  assert.equal(pickHost({ ...on, home: "" }, "home", "x.ts.net"), "x.ts.net");
  assert.equal(pickHost({ ...on, away: "" }, "away", "192.168.1.10"), "192.168.1.10");
});

test("stored links only swap when they point at your own addresses", () => {
  assert.equal(swapUrl("http://server.tailnet.ts.net:2283/photos", on, "home", "server.tailnet.ts.net"), "http://192.168.1.10:2283/photos");
  assert.equal(swapUrl("http://192.168.1.10:8096/", on, "away", "192.168.1.10"), "http://server.tailnet.ts.net:8096/");
  assert.equal(swapUrl("https://example.com/page", on, "home", "192.168.1.10"), "https://example.com/page");
  assert.equal(swapUrl("not a url", on, "home", "192.168.1.10"), "not a url");
  assert.equal(swapUrl("http://192.168.1.10:1/", { ...on, enabled: false }, "away", "192.168.1.10"), "http://192.168.1.10:1/");
});

test("address input is cleaned to a bare host", () => {
  assert.equal(cleanHost(" http://192.168.1.10:3333/dash "), "192.168.1.10");
  assert.equal(cleanHost("server.tailnet.ts.net"), "server.tailnet.ts.net");
  assert.equal(cleanHost("bad host!"), "");
  assert.equal(cleanHost(""), "");
});

test("app links are plain http even when the dashboard is on https", () => {
  assert.equal(appUrl("server.tail1234.ts.net", 8096), "http://server.tail1234.ts.net:8096");
  assert.equal(appUrl("100.64.0.5", 3000), "http://100.64.0.5:3000");
});

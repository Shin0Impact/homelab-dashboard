import { test } from "node:test";
import assert from "node:assert/strict";
import { pickHost, swapUrl, cleanHost } from "../../src/lib/homeNetworkCore.js";

const on = { enabled: true, home: "10.0.0.224", away: "bathish.tail.ts.net" };

test("links follow where you are, and do nothing when switched off or unconfigured", () => {
  assert.equal(pickHost(on, "home", "bathish.tail.ts.net"), "10.0.0.224");
  assert.equal(pickHost(on, "away", "10.0.0.224"), "bathish.tail.ts.net");
  assert.equal(pickHost(on, "unknown", "10.0.0.224"), "10.0.0.224");
  assert.equal(pickHost({ ...on, enabled: false }, "home", "x.ts.net"), "x.ts.net");
  assert.equal(pickHost({ ...on, home: "" }, "home", "x.ts.net"), "x.ts.net");
  assert.equal(pickHost({ ...on, away: "" }, "away", "10.0.0.224"), "10.0.0.224");
});

test("stored links only swap when they point at your own addresses", () => {
  assert.equal(swapUrl("http://bathish.tail.ts.net:2283/photos", on, "home", "bathish.tail.ts.net"), "http://10.0.0.224:2283/photos");
  assert.equal(swapUrl("http://10.0.0.224:8096/", on, "away", "10.0.0.224"), "http://bathish.tail.ts.net:8096/");
  assert.equal(swapUrl("https://github.com/Shin0Impact", on, "home", "10.0.0.224"), "https://github.com/Shin0Impact");
  assert.equal(swapUrl("not a url", on, "home", "10.0.0.224"), "not a url");
  assert.equal(swapUrl("http://10.0.0.224:1/", { ...on, enabled: false }, "away", "10.0.0.224"), "http://10.0.0.224:1/");
});

test("address input is cleaned to a bare host", () => {
  assert.equal(cleanHost(" http://10.0.0.224:3333/dash "), "10.0.0.224");
  assert.equal(cleanHost("bathish.taile08e7b.ts.net"), "bathish.taile08e7b.ts.net");
  assert.equal(cleanHost("bad host!"), "");
  assert.equal(cleanHost(""), "");
});

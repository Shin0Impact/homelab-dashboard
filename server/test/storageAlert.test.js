import { test } from "node:test";
import assert from "node:assert/strict";
import { interpret } from "../helpers/storageAlert.js";

const NOW = Date.parse("2026-12-09T14:55:00+02:00");
const file = (o) => JSON.stringify(o);

test("a fresh ok result is ok", () => {
  assert.equal(interpret(file({ ok: true, message: "OK", checked: "2026-12-09T14:52:00+02:00" }), NOW).state, "ok");
});

test("a fresh failing result is a problem and keeps the message", () => {
  const r = interpret(file({ ok: false, message: "4TB drive is not mounted.", checked: "2026-12-09T14:52:00+02:00" }), NOW);
  assert.equal(r.state, "problem");
  assert.equal(r.message, "4TB drive is not mounted.");
});

test("a result older than 30 minutes means the check is not running, even if it said ok", () => {
  const r = interpret(file({ ok: true, message: "OK", checked: "2026-12-09T14:10:00+02:00" }), NOW);
  assert.equal(r.state, "stale");
});

test("missing and unreadable files are reported, not hidden", () => {
  assert.equal(interpret(null, NOW).state, "missing");
  assert.equal(interpret("{nope", NOW).state, "invalid");
  assert.equal(interpret(file({ message: "x" }), NOW).state, "invalid");
});

test("without a usable time, the file's own modified time decides", () => {
  assert.equal(interpret(file({ ok: true, message: "OK" }), NOW, NOW - 60_000).state, "ok");
  assert.equal(interpret(file({ ok: true, message: "OK" }), NOW, NOW - 3600_000).state, "stale");
});

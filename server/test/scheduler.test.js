import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { isDue, partsIn, sanitizeJob } from "../helpers/scheduler.js";
import { boot } from "./boot.js";

const job = (when, extra = {}) => ({ enabled: true, tz: "Asia/Jerusalem", when, lastRun: null, lastSlot: null, ...extra });
// 2026-11-28 02:30 UTC is 04:30 in Jerusalem (UTC+2 in November)
const T = Date.parse("2026-11-28T02:30:00Z");

test("wall-clock time uses the job's time zone", () => {
  assert.deepEqual(partsIn(T, "Asia/Jerusalem"), { date: "2026-11-28", time: "04:30", dow: 6 });
  assert.equal(partsIn(T, "UTC").time, "02:30");
});

test("daily job runs once per day, shortly after its time", () => {
  assert.equal(isDue(job({ kind: "daily", time: "04:00" }), T).due, true);
  assert.equal(isDue(job({ kind: "daily", time: "04:00" }, { lastSlot: "2026-11-28T04:00" }), T).due, false);
  assert.equal(isDue(job({ kind: "daily", time: "05:00" }), T).due, false, "not yet");
  assert.equal(isDue(job({ kind: "daily", time: "02:00" }), T).due, false, "missed by more than an hour: skip");
});

test("weekly job only on chosen days (Saturday = 6)", () => {
  assert.equal(isDue(job({ kind: "weekly", time: "04:00", days: [6] }), T).due, true);
  assert.equal(isDue(job({ kind: "weekly", time: "04:00", days: [0, 1] }), T).due, false);
});

test("interval and one-time jobs", () => {
  assert.equal(isDue(job({ kind: "interval", everyHours: 6 }, { lastRun: { t: T - 7 * 3600_000 } }), T).due, true);
  assert.equal(isDue(job({ kind: "interval", everyHours: 6 }, { lastRun: { t: T - 3600_000 } }), T).due, false);
  assert.equal(isDue(job({ kind: "once", at: "2026-11-28T02:00:00Z" }), T).due, true);
  assert.equal(isDue(job({ kind: "once", at: "2026-11-28T02:00:00Z" }, { lastRun: { t: 1 } }), T).due, false);
  assert.equal(isDue(job({ kind: "once", at: "2026-12-21T02:00:00Z" }), T).due, false);
});

test("validation rejects unsafe or incomplete jobs", () => {
  const base = { action: "container", target: "plex", param: "restart", tz: "Asia/Jerusalem", when: { kind: "daily", time: "04:00" } };
  assert.ok(sanitizeJob(base).job);
  assert.ok(sanitizeJob({ ...base, target: "x; rm -rf /" }).error);
  assert.ok(sanitizeJob({ ...base, param: "remove" }).error);
  assert.ok(sanitizeJob({ ...base, action: "shell" }).error);
  assert.ok(sanitizeJob({ ...base, when: { kind: "daily", time: "25:00" } }).error);
  assert.ok(sanitizeJob({ action: "stack", target: "homelab-dashboard", when: { kind: "daily", time: "04:00" } }).error, "can't schedule the app updating itself");
});

let S;
before(async () => { S = await boot(); });
after(() => S?.stop());

test("schedules API: create, list, disable, delete", async () => {
  const created = await (await S.post("/schedules", { action: "backup", name: "Nightly", tz: "Asia/Jerusalem", when: { kind: "daily", time: "03:30" } })).json();
  assert.equal(created.name, "Nightly");
  let list = await (await S.call("/schedules")).json();
  assert.equal(list.jobs.length, 1);
  await S.put(`/schedules/${created.id}`, { ...created, enabled: false });
  list = await (await S.call("/schedules")).json();
  assert.equal(list.jobs[0].enabled, false);
  await S.call(`/schedules/${created.id}`, { method: "DELETE" });
  assert.equal((await (await S.call("/schedules")).json()).jobs.length, 0);
});

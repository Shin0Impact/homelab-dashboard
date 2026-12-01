import fs from "fs";
import path from "path";
import crypto from "crypto";
import { USERS_FILE, SELF_STACK } from "../config/constants.js";
import { docker } from "./dockerUtils.js";
import { runBackup } from "./backup.js";
import { getUpdateStatus, invalidateUpdateCache } from "./updates.js";
import { sendAlert } from "./notify.js";
import { readHomepage } from "./homepage.js";
import { record } from "./audit.js";
import { snapshotCompose } from "./snapshots.js";
import { checkDisks } from "./smart.js";

// Scheduled tasks. Only a fixed set of actions can be scheduled; nothing here
// runs arbitrary shell commands.
const FILE = path.join(path.dirname(USERS_FILE), "schedules.json");

export const ACTIONS = {
  backup: { label: "Back up now", needs: null },
  container: { label: "Restart, start or stop a container", needs: "container" },
  stack: { label: "Update a stack", needs: "stack" },
  "update-all": { label: "Update all stacks", needs: null },
  "update-check": { label: "Check for updates and tell me", needs: null },
  "disk-check": { label: "Check disk health and tell me", needs: null },
};

export const readJobs = () => { try { return JSON.parse(fs.readFileSync(FILE, "utf-8")); } catch { return []; } };
const writeJobs = (jobs) => {
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(jobs, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
};

const validTz = (tz) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } };
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function sanitizeJob(input, old) {
  const action = ACTIONS[input?.action] ? input.action : null;
  if (!action) return { error: "Choose what to run" };
  const name = String(input.name || "").trim().slice(0, 80) || ACTIONS[action].label;
  const job = { id: old?.id || crypto.randomUUID(), name, action, enabled: input.enabled !== false, tz: validTz(input.tz) ? input.tz : "UTC", lastRun: old?.lastRun || null, lastSlot: old?.lastSlot || null, done: false };
  if (action === "container") {
    if (!/^[\w.-]{1,128}$/.test(input.target || "")) return { error: "Choose a container" };
    if (!["restart", "start", "stop"].includes(input.param)) return { error: "Choose restart, start or stop" };
    job.target = input.target; job.param = input.param;
  }
  if (action === "stack") {
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(input.target || "")) return { error: "Choose a stack" };
    if (input.target === SELF_STACK) return { error: "This app updates itself from Maintenance, not from a schedule" };
    job.target = input.target;
  }
  const w = input.when || {};
  if (w.kind === "daily" || w.kind === "weekly") {
    if (!TIME_RE.test(w.time || "")) return { error: "Pick a time like 04:00" };
    job.when = { kind: w.kind, time: w.time };
    if (w.kind === "weekly") {
      const days = [...new Set((Array.isArray(w.days) ? w.days : []).map(Number))].filter((d) => d >= 0 && d <= 6);
      if (!days.length) return { error: "Pick at least one day" };
      job.when.days = days;
    }
  } else if (w.kind === "interval") {
    const h = Number(w.everyHours);
    if (!(h >= 1 && h <= 720)) return { error: "Repeat every 1 to 720 hours" };
    job.when = { kind: "interval", everyHours: h };
  } else if (w.kind === "once") {
    const at = Date.parse(w.at);
    if (!at) return { error: "Pick a date and time" };
    job.when = { kind: "once", at: new Date(at).toISOString() };
  } else return { error: "Choose when to run" };
  return { job };
}

// Local wall-clock parts in a time zone.
export function partsIn(ms, tz) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" });
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}

const CATCH_UP_MS = 60 * 60 * 1000; // run a missed slot if the server was off for under an hour

// Is the job due at `now`? Returns { due, slot }. Pure, so it can be tested.
export function isDue(job, now) {
  if (!job.enabled || job.done) return { due: false };
  const w = job.when;
  if (w.kind === "once") return { due: now >= Date.parse(w.at) && !job.lastRun, slot: "once" };
  if (w.kind === "interval") {
    const last = job.lastRun?.t || 0;
    return { due: !last || now - last >= w.everyHours * 3600_000, slot: "interval" };
  }
  const p = partsIn(now, job.tz);
  if (w.kind === "weekly" && !w.days.includes(p.dow)) return { due: false };
  const slot = `${p.date}T${w.time}`;
  if (job.lastSlot === slot || p.time < w.time) return { due: false };
  // How late are we? Minutes between now and the slot time today.
  const [h, m] = w.time.split(":").map(Number), [ch, cm] = p.time.split(":").map(Number);
  const lateMs = ((ch * 60 + cm) - (h * 60 + m)) * 60_000;
  return { due: lateMs <= CATCH_UP_MS, slot };
}

const sink = () => { let text = ""; return { write(d) { text += d; }, writableEnded: false, get text() { return text; } }; };

async function execute(job) {
  switch (job.action) {
    case "backup": {
      const r = await runBackup("scheduler");
      if (!r.ok) throw new Error(r.error);
      return `Backup ${r.file}`;
    }
    case "container": {
      const c = docker.getContainer(job.target);
      await c[job.param]();
      return `Container ${job.target}: ${job.param}`;
    }
    case "stack": return updateStacks([job.target]);
    case "update-all": {
      invalidateUpdateCache();
      const st = await getUpdateStatus(true);
      const names = st.stacks.filter((s) => s.hasUpdate).map((s) => s.name);
      if (!names.length) return "Nothing to update";
      return updateStacks(names);
    }
    case "update-check": {
      invalidateUpdateCache();
      const st = await getUpdateStatus(true);
      const names = st.stacks.filter((s) => s.hasUpdate).map((s) => s.name);
      if (names.length) await sendAlert("Updates available", `${names.length} stack(s) have updates: ${names.join(", ")}`, readHomepage().alerts);
      return names.length ? `${names.length} update(s) available` : "Everything is up to date";
    }
    case "disk-check": return checkDisks();
    default: throw new Error("Unknown action");
  }
}

async function updateStacks(names) {
  const { resolveStackDir, findComposeFile, streamDocker, busy } = await import("./stackFiles.js");
  const done = [];
  for (const name of names) {
    const dir = await resolveStackDir(name);
    if (!dir) throw new Error(`Stack "${name}" not found`);
    if (busy.has(name)) throw new Error(`Stack "${name}" is busy`);
    busy.add(name);
    try {
      snapshotCompose(dir, findComposeFile(dir), "update");
      const out = sink();
      let code = await streamDocker(out, dir, name, ["pull"]);
      if (code === 0) code = await streamDocker(out, dir, name, ["up", "-d", "--remove-orphans"]);
      if (code !== 0) throw new Error(`${name}: ${out.text.trim().split("\n").pop()}`);
      done.push(name);
    } finally {
      busy.delete(name);
    }
  }
  invalidateUpdateCache();
  return `Updated ${done.join(", ")}`;
}

const running = new Set();

export async function runJob(job, who = "scheduler") {
  if (running.has(job.id)) return;
  running.add(job.id);
  let result;
  try {
    result = { t: Date.now(), ok: true, msg: await execute(job) };
  } catch (err) {
    result = { t: Date.now(), ok: false, msg: String(err.message).slice(0, 300) };
    sendAlert("Scheduled task failed", `${job.name}: ${result.msg}`, readHomepage().alerts).catch(() => {});
  } finally {
    running.delete(job.id);
  }
  const jobs = readJobs();
  const cur = jobs.find((j) => j.id === job.id);
  if (cur) {
    cur.lastRun = result;
    if (job.when.kind === "once") { cur.done = true; cur.enabled = false; }
    writeJobs(jobs);
  }
  record({ user: who, text: `Scheduled task "${job.name}": ${result.ok ? result.msg : "FAILED, " + result.msg}` });
  return result;
}

async function tick() {
  const now = Date.now();
  for (const job of readJobs()) {
    const { due, slot } = isDue(job, now);
    if (!due) continue;
    // Claim the slot before running so a slow job isn't started twice.
    const jobs = readJobs();
    const cur = jobs.find((j) => j.id === job.id);
    if (cur && slot && slot !== "once" && slot !== "interval") { cur.lastSlot = slot; writeJobs(jobs); }
    runJob(job).catch((e) => console.error("[scheduler]", e.message));
  }
}

export function startScheduler() {
  setInterval(() => tick().catch((e) => console.error("[scheduler]", e.message)), 30_000).unref();
}

export function saveJobs(jobs) { writeJobs(jobs); }

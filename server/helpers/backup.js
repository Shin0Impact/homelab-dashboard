import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { USERS_FILE, STACKS_DIR } from "../config/constants.js";
import { sendAlert } from "./notify.js";
import { readHomepage } from "./homepage.js";
import { record } from "./audit.js";

// Backs up app configs and databases (not media) as a tar.gz on a chosen drive.
const FILE = path.join(path.dirname(USERS_FILE), "backups.json");
const PREFIX = "homelab-backup-";

const roots = () =>
  (process.env.FILE_ROOTS || "/opt/appdata=App data,/mnt/4TB1=4TB Drive")
    .split(",").map((s) => path.resolve(s.split("=")[0].trim())).filter((p) => fs.existsSync(p));

export const DEFAULT_EXCLUDES = [
  "*/cache/*", "*/Cache/*", "*/logs/*", "*/log/*", "*.log", "*/tmp/*", "*/transcodes/*",
  "*/recordings/*", "*/clips/*", "*/exports/*", "*/thumbs/*", "*/encoded-video/*", "*/.trash/*",
];

function defaults() {
  const r = roots();
  const sources = [...new Set(["/opt/appdata", STACKS_DIR].map((p) => path.resolve(p)))].filter((p) => fs.existsSync(p));
  const dest = r.length ? path.join(r.find((p) => !sources.includes(p)) || r[0], "backups") : "";
  return { sources, dest, keep: 7, excludes: DEFAULT_EXCLUDES };
}

function readState() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf-8"));
    return { config: { ...defaults(), ...j.config }, last: j.last || null };
  } catch {
    return { config: defaults(), last: null };
  }
}
function writeState(s) {
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
}

const inside = (child, parent) => child === parent || child.startsWith(parent + path.sep);
const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };

// Returns { config } or { error }.
export function validateConfig(input) {
  const allowed = [...roots(), path.resolve(STACKS_DIR)].map(real).filter(Boolean);
  const out = {};
  if (!Array.isArray(input.sources) || !input.sources.length || input.sources.length > 20) return { error: "Choose at least one folder to back up" };
  out.sources = [];
  for (const s of input.sources) {
    const r = typeof s === "string" ? real(path.resolve(s)) : null;
    if (!r || !fs.statSync(r).isDirectory()) return { error: `"${s}" is not a folder I can see` };
    if (!allowed.some((a) => inside(r, a))) return { error: `"${s}" is outside the folders this app is allowed to use` };
    out.sources.push(r);
  }
  const dest = typeof input.dest === "string" ? path.resolve(input.dest) : "";
  const fileRoots = roots().map(real).filter(Boolean);
  const destParent = real(path.dirname(dest)) || real(dest);
  if (!dest || !destParent || !fileRoots.some((a) => inside(destParent, a))) return { error: "The backup folder must be inside one of your drives (for example /mnt/4TB1/backups)" };
  out.dest = dest;
  out.keep = Math.min(Math.max(parseInt(input.keep, 10) || 7, 1), 60);
  const ex = (Array.isArray(input.excludes) ? input.excludes : []).map((e) => String(e).trim()).filter(Boolean);
  if (ex.length > 60 || ex.some((e) => e.length > 200 || /[\n\0]/.test(e))) return { error: "Too many or invalid skip patterns" };
  out.excludes = ex;
  return { config: out };
}

export function getBackupState() {
  const s = readState();
  let files = [];
  try {
    files = fs.readdirSync(s.config.dest).filter((f) => f.startsWith(PREFIX) && f.endsWith(".tar.gz")).sort().reverse()
      .map((f) => { const st = fs.statSync(path.join(s.config.dest, f)); return { name: f, bytes: st.size, t: st.mtimeMs }; });
  } catch { /* destination not created yet */ }
  return { ...s, files, running };
}

export function saveConfig(config) {
  const s = readState();
  writeState({ ...s, config });
}

let running = false;
export const isBackupRunning = () => running;

export async function runBackup(who = "scheduler") {
  if (running) throw Object.assign(new Error("A backup is already running"), { status: 409 });
  const { config } = readState();
  const started = Date.now();
  running = true;
  let result;
  try {
    fs.mkdirSync(config.dest, { recursive: true });
    const free = (() => { try { const s = fs.statfsSync(config.dest); return s.bavail * s.bsize; } catch { return Infinity; } })();
    if (free < 512 * 1024 * 1024) throw new Error("Less than 512 MB free on the backup drive");

    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const name = `${PREFIX}${stamp}.tar.gz`;
    const tmp = path.join(config.dest, `${name}.partial`);
    const excludes = [...config.excludes, config.dest, config.dest.replace(/^\//, "")]; // never back up the backups (members are stored without a leading slash)
    const args = ["-czf", tmp, ...excludes.flatMap((e) => ["--exclude", e]), ...config.sources.map((s) => s.replace(/^\//, ""))];
    let stderr = "";
    const code = await new Promise((resolve) => {
      const c = spawn("tar", args, { cwd: "/" });
      c.stderr.on("data", (d) => { stderr = (stderr + d).slice(-2000); });
      c.on("error", (e) => { stderr += e.message; resolve(1); });
      c.on("close", resolve);
    });
    // tar exits 1 when a file changed while being read (normal for live apps): treat as success if the archive exists.
    if (code > 1 || !fs.existsSync(tmp)) { fs.rmSync(tmp, { force: true }); throw new Error(stderr.trim().split("\n").pop() || `tar exited with ${code}`); }
    fs.renameSync(tmp, path.join(config.dest, name));

    const all = fs.readdirSync(config.dest).filter((f) => f.startsWith(PREFIX) && f.endsWith(".tar.gz")).sort();
    for (const old of all.slice(0, Math.max(0, all.length - config.keep))) fs.rmSync(path.join(config.dest, old), { force: true });

    result = { t: Date.now(), ok: true, file: name, bytes: fs.statSync(path.join(config.dest, name)).size, seconds: Math.round((Date.now() - started) / 1000), warning: code === 1 ? "Some files changed while being copied" : undefined };
  } catch (err) {
    result = { t: Date.now(), ok: false, error: err.message, seconds: Math.round((Date.now() - started) / 1000) };
  } finally {
    running = false;
  }
  writeState({ ...readState(), last: result });
  record({ user: who, text: result.ok ? `Backup finished (${Math.round(result.bytes / 1048576)} MB, ${result.seconds}s)` : `Backup FAILED: ${result.error}` });
  if (!result.ok) sendAlert("Backup failed", result.error, readHomepage().alerts).catch(() => {});
  return result;
}

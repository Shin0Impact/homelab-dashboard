import express from "express";
import fs from "fs";
import path from "path";
import os from "os";
import { spawn } from "child_process";
import { STACKS_DIR, SELF_STACK } from "../config/constants.js";
import { docker, inferStackCategory } from "../helpers/dockerUtils.js";
import { execFileAsync } from "../helpers/sysInfo.js";
import { authenticateToken, requireAdmin } from "./auth.js";
import { snapshotCompose, listSnapshots, readSnapshot } from "../helpers/snapshots.js";

const router = express.Router();

const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const COMPOSE_NAMES = ["compose.yaml", "compose.yml", "docker-compose.yml", "docker-compose.yaml"];
const MAX_FILE_BYTES = 512 * 1024;
const ACTIONS = ["up", "down", "restart", "stop", "start", "pull", "update"];
// Actions that would kill this very process mid-request.
const SELF_UNSAFE = new Set(["down", "restart", "stop", "update", "up"]);

export const busy = new Set();

export function stackDir(name) {
  if (!NAME_RE.test(name)) return null;
  const dir = path.join(STACKS_DIR, name);
  // Never follow a symlink out of the stacks root.
  try {
    const real = fs.realpathSync(dir);
    if (path.dirname(real) !== fs.realpathSync(STACKS_DIR)) return null;
  } catch {
    /* dir may not exist yet (create) */
  }
  return dir;
}

export function findComposeFile(dir) {
  for (const n of COMPOSE_NAMES) {
    const p = path.join(dir, n);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function readText(p) {
  try {
    return fs.readFileSync(p, "utf-8");
  } catch {
    return "";
  }
}

function writeAtomic(p, content, mode = 0o644) {
  const tmp = `${p}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, content, { mode });
  fs.renameSync(tmp, p);
}

function validateContent(compose, env) {
  if (typeof compose !== "string" || !compose.trim()) return "Compose content is empty";
  if (Buffer.byteLength(compose) > MAX_FILE_BYTES) return "Compose file too large";
  if (env !== undefined && (typeof env !== "string" || Buffer.byteLength(env) > MAX_FILE_BYTES)) {
    return "Invalid or oversized .env";
  }
  return null;
}

// `docker compose config -q` parses and validates without touching anything.
async function lintCompose(dir, composeText, envText) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "stack-lint-"));
  try {
    const f = path.join(tmpDir, "compose.yaml");
    fs.writeFileSync(f, composeText);
    const args = ["compose", "-f", f, "--project-directory", dir];
    if (envText !== undefined) {
      const e = path.join(tmpDir, ".env");
      fs.writeFileSync(e, envText);
      args.push("--env-file", e);
    }
    await execFileAsync("docker", [...args, "config", "-q"], { timeout: 30000 });
    return null;
  } catch (err) {
    return (err.stderr || err.message || "Invalid compose file").toString().trim();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function streamDocker(res, dir, name, args) {
  return new Promise((resolve) => {
    const child = spawn("docker", ["compose", "-p", name, ...args], {
      cwd: dir,
      env: { ...process.env, COMPOSE_ANSI: "never", NO_COLOR: "1" },
    });
    const killer = setTimeout(() => child.kill("SIGTERM"), 15 * 60 * 1000);
    const write = (d) => {
      if (!res.writableEnded) res.write(d);
    };
    child.stdout.on("data", write);
    child.stderr.on("data", write);
    child.on("error", (e) => {
      write(`\n[error] ${e.message}\n`);
      clearTimeout(killer);
      resolve(1);
    });
    child.on("close", (code) => {
      clearTimeout(killer);
      resolve(code ?? 1);
    });
  });
}

export async function projectStatus() {
  const map = new Map();
  try {
    const containers = await docker.listContainers({ all: true });
    for (const c of containers) {
      const p = c.Labels?.["com.docker.compose.project"];
      if (!p) continue;
      const s = map.get(p) || { total: 0, running: 0, images: [], workingDir: c.Labels["com.docker.compose.project.working_dir"] };
      s.total += 1;
      if (c.Image) s.images.push(c.Image);
      if (c.State === "running") s.running += 1;
      map.set(p, s);
    }
  } catch {
    /* docker unavailable */
  }
  return map;
}

// ---- list -------------------------------------------------------------
router.get("/", authenticateToken, async (req, res) => {
  const status = await projectStatus();
  const stacks = [];
  const seen = new Set();

  if (fs.existsSync(STACKS_DIR)) {
    for (const d of fs.readdirSync(STACKS_DIR, { withFileTypes: true })) {
      if (!d.isDirectory() || !NAME_RE.test(d.name)) continue;
      const file = findComposeFile(path.join(STACKS_DIR, d.name));
      if (!file) continue;
      const s = status.get(d.name);
      seen.add(d.name);
      let images = s?.images || [];
      if (!images.length) {
        try { images = [...fs.readFileSync(file, "utf8").matchAll(/^\s*image:\s*["']?([^\s"']+)/gm)].map((m) => m[1]); } catch { /* unreadable */ }
      }
      stacks.push({
        name: d.name,
        category: inferStackCategory(d.name, images),
        managed: true,
        file: path.basename(file),
        total: s?.total || 0,
        running: s?.running || 0,
        state: !s ? "inactive" : s.running === s.total ? "running" : s.running === 0 ? "stopped" : "partial",
        isSelf: d.name === SELF_STACK,
      });
    }
  }
  // Projects Docker knows about that live outside the stacks root.
  for (const [name, s] of status) {
    if (seen.has(name)) continue;
    stacks.push({
      name, category: inferStackCategory(name, s.images), managed: false, file: null, total: s.total, running: s.running,
      state: s.running === s.total ? "running" : s.running === 0 ? "stopped" : "partial",
      isSelf: name === SELF_STACK,
    });
  }
  stacks.sort((a, b) => a.name.localeCompare(b.name));
  res.json({ root: STACKS_DIR, stacks });
});

// ---- read (admin: .env holds secrets) ---------------------------------
router.get("/:name", authenticateToken, requireAdmin, (req, res) => {
  const dir = stackDir(req.params.name);
  if (!dir || !fs.existsSync(dir)) return res.status(404).json({ message: "Stack not found" });
  const file = findComposeFile(dir);
  if (!file) return res.status(404).json({ message: "No compose file in this stack" });
  res.json({
    name: req.params.name,
    file: path.basename(file),
    compose: readText(file),
    env: readText(path.join(dir, ".env")),
  });
});

// ---- create -----------------------------------------------------------
router.post("/", authenticateToken, requireAdmin, async (req, res) => {
  const { name, compose, env = "" } = req.body || {};
  const dir = stackDir(name);
  if (!dir) return res.status(400).json({ message: "Name must be lowercase letters, numbers, - or _" });
  if (fs.existsSync(dir)) return res.status(409).json({ message: "A stack with this name already exists" });
  const bad = validateContent(compose, env);
  if (bad) return res.status(400).json({ message: bad });
  const lint = await lintCompose(dir, compose, env);
  if (lint) return res.status(400).json({ message: "Compose validation failed", details: lint });

  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, "compose.yaml"), compose);
  if (env) writeAtomic(path.join(dir, ".env"), env, 0o600);
  res.status(201).json({ name });
});

// ---- save (optionally deploy, with rollback) --------------------------
router.put("/:name", authenticateToken, requireAdmin, async (req, res) => {
  const name = req.params.name;
  const dir = stackDir(name);
  if (!dir || !fs.existsSync(dir)) return res.status(404).json({ message: "Stack not found" });
  const { compose, env, deploy = false } = req.body || {};
  const bad = validateContent(compose, env);
  if (bad) return res.status(400).json({ message: bad });
  if (deploy && name === SELF_STACK) {
    return res.status(400).json({ message: "Save only: redeploy the dashboard itself from the host (docker compose up -d)." });
  }
  if (busy.has(name)) return res.status(409).json({ message: "Another action is running on this stack" });

  const lint = await lintCompose(dir, compose, env);
  if (lint) return res.status(400).json({ message: "Compose validation failed", details: lint });

  const file = findComposeFile(dir) || path.join(dir, "compose.yaml");
  const envFile = path.join(dir, ".env");
  const oldCompose = readText(file);
  const hadEnv = fs.existsSync(envFile);
  const oldEnv = readText(envFile);

  // Keep the previous version in <stack>/.history (newest 20).
  snapshotCompose(dir, file, "save");
  writeAtomic(file, compose);
  if (env !== undefined) writeAtomic(envFile, env, 0o600);

  if (!deploy) return res.json({ saved: true });

  busy.add(name);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("X-Accel-Buffering", "no");
  res.write(`$ docker compose -p ${name} up -d --remove-orphans\n`);
  const code = await streamDocker(res, dir, name, ["up", "-d", "--remove-orphans"]);
  if (code !== 0) {
    res.write("\n[deploy failed] restoring previous files and re-applying...\n");
    writeAtomic(file, oldCompose);
    if (hadEnv) writeAtomic(envFile, oldEnv, 0o600);
    else if (env !== undefined) fs.rmSync(envFile, { force: true });
    if (oldCompose.trim()) await streamDocker(res, dir, name, ["up", "-d", "--remove-orphans"]);
    res.write(`\n[exit ${code}] rolled back\n`);
  } else {
    res.write("\n[done]\n");
  }
  busy.delete(name);
  res.end();
});

// ---- earlier versions of the compose file ----
router.get("/:name/history", authenticateToken, requireAdmin, (req, res) => {
  const dir = stackDir(req.params.name);
  if (!dir || !fs.existsSync(dir)) return res.status(404).json({ message: "Stack not found" });
  res.json(listSnapshots(dir));
});
router.get("/:name/history/:file", authenticateToken, requireAdmin, (req, res) => {
  const dir = stackDir(req.params.name);
  const content = dir && readSnapshot(dir, req.params.file);
  if (content === null || content === undefined) return res.status(404).json({ message: "Version not found" });
  res.json({ compose: content });
});

// ---- live logs for the whole stack ----------------------------------------
export async function resolveStackDir(name) {
  let dir = stackDir(name);
  if (dir && fs.existsSync(dir) && findComposeFile(dir)) return dir;
  const info = (await projectStatus()).get(name);
  if (NAME_RE.test(name) && info?.workingDir && fs.existsSync(info.workingDir)) return info.workingDir;
  return null;
}

router.get("/:name/logs", authenticateToken, requireAdmin, async (req, res) => {
  const { name } = req.params;
  const dir = await resolveStackDir(name);
  if (!dir) return res.status(404).json({ message: "Stack not found" });
  const tail = Math.min(Math.max(parseInt(req.query.tail, 10) || 200, 10), 2000);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("X-Accel-Buffering", "no");
  const child = spawn("docker", ["compose", "-p", name, "logs", "-f", "--tail", String(tail), "--no-color", "--timestamps"], {
    cwd: dir,
    env: { ...process.env, COMPOSE_ANSI: "never", NO_COLOR: "1" },
  });
  child.stdout.on("data", (d) => res.write(d));
  child.stderr.on("data", (d) => res.write(d));
  child.on("error", (e) => { res.write(`\n[error] ${e.message}\n`); res.end(); });
  child.on("close", () => res.end());
  res.on("close", () => child.kill("SIGTERM")); // viewer closed the pane
});

// ---- actions (streamed output) ----------------------------------------
router.post("/:name/:action", authenticateToken, requireAdmin, async (req, res) => {
  const { name, action } = req.params;
  if (!ACTIONS.includes(action)) return res.status(400).json({ message: "Unknown action" });

  // Unmanaged projects can still be controlled through their working dir.
  let dir = stackDir(name);
  if (!dir || !fs.existsSync(dir) || !findComposeFile(dir)) {
    const info = (await projectStatus()).get(name);
    if (!NAME_RE.test(name) || !info?.workingDir || !fs.existsSync(info.workingDir)) {
      return res.status(404).json({ message: "Stack not found" });
    }
    dir = info.workingDir;
  }
  if (name === SELF_STACK && SELF_UNSAFE.has(action)) {
    return res.status(400).json({ message: "The dashboard can't stop or redeploy itself. Use the host shell." });
  }
  if (busy.has(name)) return res.status(409).json({ message: "Another action is running on this stack" });

  const cmds = {
    up: [["up", "-d", "--remove-orphans"]],
    down: [["down"]],
    restart: [["restart"]],
    stop: [["stop"]],
    start: [["start"]],
    pull: [["pull"]],
    update: [["pull"], ["up", "-d", "--remove-orphans"]],
  }[action];

  busy.add(name);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("X-Accel-Buffering", "no");
  let code = 0;
  for (const args of cmds) {
    res.write(`$ docker compose -p ${name} ${args.join(" ")}\n`);
    code = await streamDocker(res, dir, name, args);
    if (code !== 0) break;
  }
  res.write(code === 0 ? "\n[done]\n" : `\n[exit ${code}]\n`);
  busy.delete(name);
  res.end();
});

// ---- delete: take it down, then move the folder aside (recoverable) ----
router.delete("/:name", authenticateToken, requireAdmin, async (req, res) => {
  const name = req.params.name;
  const dir = stackDir(name);
  if (!dir || !fs.existsSync(dir)) return res.status(404).json({ message: "Stack not found" });
  if (name === SELF_STACK) return res.status(400).json({ message: "Can't delete the dashboard's own stack" });
  if (busy.has(name)) return res.status(409).json({ message: "Another action is running on this stack" });
  busy.add(name);
  try {
    if (findComposeFile(dir)) {
      await execFileAsync("docker", ["compose", "-p", name, "down"], { cwd: dir, timeout: 120000 }).catch(() => {});
    }
    const trash = path.join(STACKS_DIR, `.trash`);
    fs.mkdirSync(trash, { recursive: true });
    fs.renameSync(dir, path.join(trash, `${name}-${Date.now()}`));
    res.json({ message: "Stack removed (files kept in .trash)" });
  } finally {
    busy.delete(name);
  }
});

export default router;

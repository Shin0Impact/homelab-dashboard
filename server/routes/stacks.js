import express from "express";
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { startSelfApply } from "../helpers/selfUpdate.js";
import { STACKS_DIR, SELF_STACK } from "../config/constants.js";
import { docker, inferStackCategory } from "../helpers/dockerUtils.js";
import { execFileAsync } from "../helpers/sysInfo.js";
import { authenticateToken, requireAdmin } from "./auth.js";
import { snapshotCompose, listSnapshots, readSnapshot } from "../helpers/snapshots.js";
import { NAME_RE, ACTIONS, SELF_UNSAFE, busy, stackDir, findComposeFile, readText, writeAtomic, validateContent, lintCompose, streamDocker, projectStatus, resolveStackDir } from "../helpers/stackFiles.js";

const router = express.Router();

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
  const self = deploy && name === SELF_STACK;
  if (self) {
    writeAtomic(file + ".prev", oldCompose);
    if (hadEnv) writeAtomic(path.join(dir, ".env.prev"), oldEnv, 0o600);
  }
  writeAtomic(file, compose);
  // An empty .env is not worth creating; it only left a root-owned file behind.
  if (env !== undefined && (env.trim() || hadEnv)) writeAtomic(envFile, env, 0o600);

  if (!deploy) return res.json({ saved: true });

  if (self) {
    try {
      await startSelfApply();
    } catch (err) {
      writeAtomic(file, oldCompose);
      return res.status(500).json({ message: `Could not restart the dashboard: ${err.message}. The file was put back.` });
    }
    return res.type("text/plain").send("[restarting] The dashboard restarts in a few seconds. If the new file fails to start, the old one is put back.\n");
  }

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

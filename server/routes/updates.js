import express from "express";
import fs from "fs";
import { authenticateToken, requireAdmin } from "./auth.js";
import { getUpdateStatus, invalidateUpdateCache } from "../helpers/updates.js";
import { selfStatus, startSelfUpdate, readSelfLog, findSelf } from "../helpers/selfUpdate.js";
import { busy, resolveStackDir, findComposeFile, streamDocker } from "../helpers/stackFiles.js";
import { snapshotCompose } from "../helpers/snapshots.js";
import { SELF_STACK } from "../config/constants.js";
import { spawn } from "child_process";

const router = express.Router();
let running = false;

router.get("/updates", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const [stacks, self] = await Promise.all([getUpdateStatus(req.query.refresh === "1"), selfStatus(undefined, { force: req.query.refresh === "1" })]);
    res.json({ ...stacks, self, applying: running });
  } catch (err) {
    res.status(500).json({ message: `Could not check for updates: ${err.message}` });
  }
});

router.get("/updates/self-log", authenticateToken, requireAdmin, async (req, res) => {
  const self = await findSelf().catch(() => null);
  res.json({ log: self?.workdir ? readSelfLog(self.workdir) : "" });
});

function prune(res) {
  return new Promise((resolve) => {
    const c = spawn("docker", ["image", "prune", "-f"]);
    c.stdout.on("data", (d) => res.write(d));
    c.stderr.on("data", (d) => res.write(d));
    c.on("error", () => resolve());
    c.on("close", () => resolve());
  });
}

// Body: { stacks: ["name", ...], self: bool, prune: bool }. Streams progress as text.
router.post("/updates/apply", authenticateToken, requireAdmin, async (req, res) => {
  const { stacks = [], self = false, prune: doPrune = false } = req.body || {};
  if (!Array.isArray(stacks) || stacks.length > 100) return res.status(400).json({ message: "Bad stack list" });
  if (running) return res.status(409).json({ message: "An update is already running" });
  running = true;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("X-Accel-Buffering", "no");

  let failed = 0;
  try {
    for (const name of stacks) {
      if (name === SELF_STACK) { res.write(`\n== ${name}: skipped (use "Update this app")\n`); continue; }
      const dir = await resolveStackDir(String(name));
      if (!dir) { res.write(`\n== ${name}: skipped (stack not found)\n`); failed++; continue; }
      if (busy.has(name)) { res.write(`\n== ${name}: skipped (busy)\n`); failed++; continue; }
      busy.add(name);
      try {
        res.write(`\n== ${name}\n`);
        snapshotCompose(dir, findComposeFile(dir), "update");
        res.write(`$ docker compose -p ${name} pull\n`);
        let code = await streamDocker(res, dir, name, ["pull"]);
        if (code === 0) {
          res.write(`$ docker compose -p ${name} up -d --remove-orphans\n`);
          code = await streamDocker(res, dir, name, ["up", "-d", "--remove-orphans"]);
        }
        if (code !== 0) { failed++; res.write(`\n[${name} failed with exit ${code}, continuing with the others]\n`); }
      } finally {
        busy.delete(name);
      }
    }
    if (doPrune) { res.write("\n== Removing old images\n"); await prune(res); }
    invalidateUpdateCache();

    if (self) {
      res.write("\n== This app\nStarting the updater. The dashboard will restart in a few seconds and this page will reload.\n");
      try {
        const { mode } = await startSelfUpdate();
        res.write(`[self-update started: ${mode}]\n`);
      } catch (err) {
        failed++;
        res.write(`[self-update could not start: ${err.message}]\n`);
      }
    }
    res.write(failed ? `\n[exit 1] ${failed} item(s) had problems\n` : "\n[done]\n");
  } catch (err) {
    res.write(`\n[exit 1] ${err.message}\n`);
  } finally {
    running = false;
    res.end();
  }
});

export default router;

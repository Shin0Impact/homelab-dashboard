import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { featureGate } from "../helpers/storage.js";
import { checkMounts } from "../helpers/mountWatch.js";
import { serverKeyStatus } from "../helpers/sshSession.js";
import { readConfig, saveConfig, cleanConfig, canRemount, remountDrive } from "../helpers/hostRemount.js";

const router = express.Router();
router.use("/remount", featureGate("mountwatch"));
let running = false;

router.get("/remount/config", authenticateToken, requireAdmin, (req, res) => {
  const cfg = readConfig();
  const k = serverKeyStatus();
  res.json({ config: cfg, hasKey: k.configured, publicKey: k.publicKey || "" });
});

router.put("/remount/config", authenticateToken, requireAdmin, (req, res) => {
  const r = cleanConfig(req.body);
  if (r.error) return res.status(400).json({ message: r.error });
  saveConfig(r.value);
  res.json({ config: r.value });
});

router.post("/remount", authenticateToken, requireAdmin, async (req, res) => {
  const cfg = readConfig();
  if (!cfg) return res.status(400).json({ message: "Set up remounting in Settings, Features, first." });
  if (running) return res.status(409).json({ message: "A remount is already running." });
  running = true;
  try {
    const { mountpoint } = req.body || {};
    const state = await checkMounts();
    if (!canRemount(state.drives, mountpoint)) return res.status(400).json({ message: "That drive is not in fstab, or it is already mounted." });
    const r = await remountDrive(mountpoint, cfg);
    const after = await checkMounts().catch(() => null);
    const mounted = Boolean(after?.drives.find((d) => d.mountpoint === mountpoint)?.mounted);
    res.json({ ok: r.ok && mounted, mounted, output: r.output, error: r.error || (r.ok && !mounted ? "The command finished but the drive still shows as not mounted." : undefined) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  } finally {
    running = false;
  }
});

export default router;

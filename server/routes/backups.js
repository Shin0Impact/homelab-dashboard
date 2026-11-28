import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { getBackupState, validateConfig, saveConfig, runBackup, isBackupRunning } from "../helpers/backup.js";

const router = express.Router();
const admin = [authenticateToken, requireAdmin];

router.get("/backups", ...admin, (req, res) => res.json(getBackupState()));

router.put("/backups/config", ...admin, (req, res) => {
  const { config, error } = validateConfig(req.body || {});
  if (error) return res.status(400).json({ message: error });
  saveConfig(config);
  res.json(getBackupState());
});

// Starts in the background and returns at once; the page polls GET /backups.
router.post("/backups/run", ...admin, (req, res) => {
  if (isBackupRunning()) return res.status(409).json({ message: "A backup is already running" });
  runBackup(req.user.username).catch(() => {});
  res.status(202).json({ started: true });
});

export default router;

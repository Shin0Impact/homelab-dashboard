import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { getSettings, saveSettings } from "../helpers/storage.js";

const router = express.Router();

// Left open (no auth): the frontend needs the theme/category config before
// a user has logged in — e.g. to paint the login screen correctly — and
// none of this is sensitive (no secrets, no per-user data).
router.get("/", (req, res) => {
  res.json(getSettings());
});

// These are global settings shared by every user of the dashboard, not a
// personal preference, so changing them is an Admin action — previously any
// authenticated Viewer could rewrite them too.
router.put("/", authenticateToken, requireAdmin, (req, res) => {
  const currentSettings = getSettings();
  // Allowlist: only known keys, with basic type checks (no mass-assignment).
  const b = req.body || {};
  const patch = {};
  if (Array.isArray(b.categories) && b.categories.every((c) => typeof c === "string" && c.length <= 40)) {
    patch.categories = b.categories.slice(0, 50);
  }
  if (typeof b.compact === "boolean") patch.compact = b.compact;
  if (typeof b.amoled === "boolean") patch.amoled = b.amoled;
  if (["default", "amoled", "light"].includes(b.theme)) patch.theme = b.theme;
  if (typeof b.accent === "string" && /^[a-z0-9-]{1,24}$/.test(b.accent)) patch.accent = b.accent;
  if (Number.isFinite(b.refresh) && b.refresh >= 1 && b.refresh <= 3600) {
    patch.refresh = Math.round(b.refresh);
  }
  const updatedSettings = { ...currentSettings, ...patch };
  saveSettings(updatedSettings);
  res.json({ success: true, settings: updatedSettings });
});

export default router;

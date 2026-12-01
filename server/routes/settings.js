import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { getSettings, saveSettings, getFeatures, getGithubToken, saveGithubToken } from "../helpers/storage.js";
import { hostfsMount } from "../helpers/localKey.js";

const router = express.Router();

// No auth here: the login screen needs the theme and categories before anyone
// has logged in, and nothing in them is sensitive.
router.get("/", (req, res) => {
  res.json({ ...getSettings(), features: getFeatures() });
});

router.get("/system", authenticateToken, requireAdmin, (req, res) => {
  res.json({ hostfsMount: hostfsMount() });
});

router.get("/github-token", authenticateToken, requireAdmin, (req, res) => {
  res.json({ set: !!getGithubToken() });
});

router.put("/github-token", authenticateToken, requireAdmin, (req, res) => {
  const token = String(req.body?.token ?? "").trim();
  if (token.length > 255 || /\s/.test(token)) return res.status(400).json({ message: "That does not look like a token." });
  saveGithubToken(token);
  res.json({ set: !!token });
});

// These settings are shared by every user, so only admins can change them.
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
  if (b.features && typeof b.features === "object") {
    const next = { ...getFeatures() };
    for (const k of Object.keys(next)) if (typeof b.features[k] === "boolean") next[k] = b.features[k];
    patch.features = next;
  }
  const updatedSettings = { ...currentSettings, ...patch };
  saveSettings(updatedSettings);
  res.json({ success: true, settings: { ...updatedSettings, features: getFeatures() } });
});

export default router;

import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { TEMPLATES, renderEnv } from "../templates/index.js";

const router = express.Router();

router.get("/apps/templates", authenticateToken, (req, res) => {
  res.json(
    TEMPLATES.map(({ id, name, description, category, icon, fields }) => ({
      id, name, description, category, icon, fields,
    })),
  );
});

// Returns the compose + .env a template would install, with the user's field
// values applied. The client then creates and deploys it through /api/stacks,
// so installs go through the same validation and rollback as hand-written ones.
router.post("/apps/render", authenticateToken, requireAdmin, (req, res) => {
  const { id, values = {} } = req.body || {};
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) return res.status(404).json({ message: "Unknown template" });
  const clean = {};
  for (const f of t.fields) {
    const v = values[f.key];
    if (v === undefined || v === "") continue;
    if (typeof v !== "string" || v.length > 300 || /[\r\n]/.test(v)) {
      return res.status(400).json({ message: `Invalid value for ${f.key}` });
    }
    clean[f.key] = v;
  }
  const missing = t.fields.filter((f) => f.required && !clean[f.key]).map((f) => f.label);
  if (missing.length) return res.status(400).json({ message: `Fill in: ${missing.join(", ")}` });
  res.json({ name: t.id, compose: t.compose, env: renderEnv(t, clean) });
});

export default router;

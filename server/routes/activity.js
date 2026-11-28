import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { readActivity } from "../helpers/audit.js";

const router = express.Router();

router.get("/activity", authenticateToken, requireAdmin, (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
  const before = Number(req.query.before) || Infinity;
  res.json(readActivity({ limit, before, user: String(req.query.user || ""), q: String(req.query.q || "").slice(0, 80) }));
});

export default router;

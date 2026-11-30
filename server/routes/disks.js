import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { getDiskHealth } from "../helpers/smart.js";
import { getStorageOverview } from "../helpers/diskLayout.js";

const router = express.Router();

router.get("/disks/health", authenticateToken, requireAdmin, async (req, res) => {
  res.json(await getDiskHealth(req.query.refresh === "1"));
});

router.get("/disks/overview", authenticateToken, requireAdmin, async (req, res) => {
  res.json(await getStorageOverview({ force: req.query.refresh === "1" }));
});

export default router;

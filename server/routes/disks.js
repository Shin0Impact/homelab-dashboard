import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { getDiskHealth } from "../helpers/smart.js";

const router = express.Router();

router.get("/disks/health", authenticateToken, requireAdmin, async (req, res) => {
  res.json(await getDiskHealth(req.query.refresh === "1"));
});

export default router;

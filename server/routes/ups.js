import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { featureGate } from "../helpers/storage.js";
import { upsStatus } from "../helpers/upsStatus.js";

const router = express.Router();

router.get("/ups", featureGate("ups"), authenticateToken, requireAdmin, async (req, res) => {
  res.json(await upsStatus());
});

export default router;

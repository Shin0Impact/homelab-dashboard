import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { featureGate } from "../helpers/storage.js";
import { checkMounts } from "../helpers/mountWatch.js";

const router = express.Router();

router.get("/storage-watch", featureGate("mountwatch"), authenticateToken, requireAdmin, async (req, res) => {
  try {
    res.json(await checkMounts());
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;

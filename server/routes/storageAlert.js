import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { featureGate } from "../helpers/storage.js";
import { readStorageAlert } from "../helpers/storageAlert.js";

const router = express.Router();

router.get("/storage-alert", featureGate("storagecheck"), authenticateToken, requireAdmin, (req, res) => {
  res.json(readStorageAlert());
});

export default router;

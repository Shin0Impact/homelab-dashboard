import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { scanLan, setDeviceName, forgetDevice, wakeDevice } from "../helpers/lanScan.js";

const router = express.Router();

router.get("/network/lan", authenticateToken, requireAdmin, async (req, res) => {
  try {
    res.json(await scanLan({ force: req.query.refresh === "1" }));
  } catch (err) {
    console.error("[lan] scan failed:", err.message);
    res.status(500).json({ error: "Scan failed" });
  }
});

router.put("/network/lan/:mac", authenticateToken, requireAdmin, (req, res) => {
  if (!setDeviceName(req.params.mac, req.body?.name)) return res.status(400).json({ error: "Invalid MAC address" });
  res.json({ ok: true });
});

router.delete("/network/lan/:mac", authenticateToken, requireAdmin, (req, res) => {
  forgetDevice(req.params.mac);
  res.json({ ok: true });
});

router.post("/network/lan/:mac/wake", authenticateToken, requireAdmin, async (req, res) => {
  try {
    await wakeDevice(req.params.mac);
    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: "Could not send the wake signal" });
  }
});

export default router;

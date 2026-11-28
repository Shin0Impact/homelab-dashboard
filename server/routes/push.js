import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { publicKey, validSubscription, addSub, removeSub, readSubs } from "../helpers/push.js";
import { sendAlert } from "../helpers/notify.js";

const router = express.Router();

router.get("/push/key", authenticateToken, requireAdmin, (req, res) => res.json({ key: publicKey(), devices: readSubs().length }));

router.post("/push/subscribe", authenticateToken, requireAdmin, (req, res) => {
  if (!validSubscription(req.body || {})) return res.status(400).json({ message: "That doesn't look like a valid push subscription" });
  addSub(req.body, req.user.username, req.get("user-agent"));
  res.status(201).json({ ok: true, devices: readSubs().length });
});

router.post("/push/unsubscribe", authenticateToken, requireAdmin, (req, res) => {
  if (typeof req.body?.endpoint === "string") removeSub(req.body.endpoint);
  res.json({ ok: true, devices: readSubs().length });
});

// Sends a test to this phone/browser only, so the result is easy to read.
router.post("/push/test", authenticateToken, requireAdmin, async (req, res) => {
  if (!readSubs().length) return res.status(400).json({ message: "No device is subscribed yet" });
  const results = await sendAlert("Test notification", "Notifications from Homelab OS are working.", {});
  res.json({ results: results.filter((r) => r.channel === "Phone") });
});

export default router;

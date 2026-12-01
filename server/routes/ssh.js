import express from "express";
import { WebSocketServer } from "ws";
import { authenticateToken, requireAdmin } from "./auth.js";
import { mintTicket, redeemTicket } from "../helpers/tickets.js";
import { featureGate, getFeatures } from "../helpers/storage.js";
import { installLocalKey } from "../helpers/localKey.js";
import { listHosts, saveHosts, openSession, forgetHostKey, validateTarget, serverKey, serverKeyStatus, generateServerKey, removeServerKey, installServerKey } from "../helpers/sshSession.js";

const router = express.Router();
router.use("/ssh", featureGate("ssh"));

router.get("/ssh/hosts", authenticateToken, requireAdmin, (req, res) => res.json(listHosts()));

router.put("/ssh/hosts", authenticateToken, requireAdmin, (req, res) => {
  const r = saveHosts(req.body?.hosts);
  if (r.error) return res.status(400).json({ message: r.error });
  res.json(r.value);
});

router.get("/ssh/config", authenticateToken, requireAdmin, (req, res) => {
  const s = serverKeyStatus();
  res.json({ serverKey: s.configured, source: s.source || null, publicKey: s.publicKey || "" });
});

router.post("/ssh/server-key", authenticateToken, requireAdmin, (req, res) => {
  if (serverKey()) return res.status(409).json({ message: "A server key already exists." });
  const r = generateServerKey();
  if (r.error) return res.status(400).json({ message: r.error });
  res.status(201).json(r.value);
});

router.post("/ssh/server-key/install", authenticateToken, requireAdmin, async (req, res) => {
  const s = serverKeyStatus();
  if (!s.configured || !s.publicKey) return res.status(400).json({ message: "Create the server key first." });
  const r = await installServerKey(req.body || {}, s.publicKey);
  if (r.error) return res.status(400).json({ message: r.error });
  res.json({ success: true });
});

router.post("/ssh/server-key/install-local", authenticateToken, requireAdmin, (req, res) => {
  const f = getFeatures();
  if (!f.hostfs || !f.hostfsWrite) return res.status(403).json({ message: "Turn on the System drive and changes to it in Settings, Features, first." });
  const s = serverKeyStatus();
  if (!s.configured || !s.publicKey) return res.status(400).json({ message: "Create the server key first." });
  const r = installLocalKey(String(req.body?.username || ""), s.publicKey);
  if (r.error) return res.status(400).json({ message: r.error });
  res.json({ success: true });
});

router.delete("/ssh/server-key", authenticateToken, requireAdmin, (req, res) => {
  if (serverKeyStatus().source === "env") return res.status(400).json({ message: "This key comes from the app's environment. Remove it there." });
  removeServerKey();
  res.json({ success: true });
});

router.post("/ssh/ticket", authenticateToken, requireAdmin, (req, res) => {
  res.json({ ticket: mintTicket("ssh", { user: req.user.username }) });
});

router.post("/ssh/forget-key", authenticateToken, requireAdmin, (req, res) => {
  const t = validateTarget({ ...req.body, username: "x" });
  if (t.error) return res.status(400).json({ message: t.error });
  forgetHostKey(`${t.value.host}:${t.value.port}`);
  res.json({ success: true });
});

const MAX_SESSIONS = 5;
let active = 0;

// WebSocket /api/ssh. Browser -> server: {type:"connect", host, port, username, password|privateKey, passphrase, cols, rows}
// then {type:"input",data} | {type:"resize",cols,rows}. Server -> browser: {type:"data",data} | {type:"status",state,message}.
export function attachSsh(httpServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  httpServer.on("upgrade", (req, socket, head) => {
    let url;
    try { url = new URL(req.url, "http://localhost"); } catch { return socket.destroy(); }
    if (url.pathname !== "/api/ssh") return;
    const data = redeemTicket(url.searchParams.get("ticket") || "", "ssh");
    if (!data) { socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n"); return socket.destroy(); }
    wss.handleUpgrade(req, socket, head, (ws) => bridge(ws, data));
  });

  function bridge(ws, { user }) {
    const send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
    if (!getFeatures().ssh) { send({ type: "status", state: "error", message: "The SSH terminal is turned off in Settings." }); return ws.close(); }
    if (active >= MAX_SESSIONS) { send({ type: "status", state: "error", message: "Too many open SSH sessions. Close one first." }); return ws.close(); }
    active++;
    let session = null;
    let label = "";
    let counted = true;
    const release = () => { if (counted) { counted = false; active--; } };
    const wait = setTimeout(() => ws.close(), 20000); // nobody sent connect details

    ws.on("message", (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return; }
      if (msg.type === "connect" && !session) {
        clearTimeout(wait);
        label = `${msg.username}@${msg.host}:${msg.port || 22}`;
        const clamp = (n, lo, hi, d) => Math.min(Math.max(Number(n) || d, lo), hi);
        session = openSession(
          { ...msg, cols: clamp(msg.cols, 10, 500, 80), rows: clamp(msg.rows, 5, 200, 24) },
          {
            data: (d) => send({ type: "data", data: d }),
            status: (state, message) => {
              if (state === "ready") console.log(`[ssh] ${user} connected to ${label}`);
              send({ type: "status", state, message });
              if (state !== "ready") { release(); ws.close(); }
            },
          },
        );
        if (!session) return;
      } else if (session && msg.type === "input" && typeof msg.data === "string") session.write(msg.data);
      else if (session && msg.type === "resize") session.resize(Math.min(Math.max(Number(msg.cols) || 80, 10), 500), Math.min(Math.max(Number(msg.rows) || 24, 5), 200));
    });
    ws.on("close", () => {
      clearTimeout(wait);
      session?.close();
      if (label) console.log(`[ssh] ${user} closed ${label}`);
      release();
    });
  }
}

export default router;

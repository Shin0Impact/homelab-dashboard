import express from "express";
import { PassThrough } from "stream";
import { WebSocketServer } from "ws";
import { docker } from "../helpers/dockerUtils.js";
import { mintTicket, redeemTicket } from "../helpers/tickets.js";
import { authenticateToken, requireAdmin } from "./auth.js";

const router = express.Router();
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;

// Live log follow (chunked text). Admin only: logs routinely contain tokens.
router.get("/containers/:id/logs/stream", authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  if (!ID_RE.test(id)) return res.status(400).json({ message: "Bad container id" });
  const tail = Math.min(Math.max(parseInt(req.query.tail, 10) || 200, 0), 5000);

  let stream;
  try {
    const container = docker.getContainer(id);
    const info = await container.inspect();
    stream = await container.logs({
      follow: true, stdout: true, stderr: true, tail, timestamps: true,
    });
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("X-Accel-Buffering", "no");
    res.setHeader("Cache-Control", "no-cache");
    if (info.Config?.Tty) {
      stream.pipe(res);
    } else {
      const out = new PassThrough();
      docker.modem.demuxStream(stream, out, out);
      out.pipe(res);
      stream.on("end", () => out.end());
    }
  } catch (err) {
    if (!res.headersSent) return res.status(500).json({ message: "Cannot read logs", details: err.message });
    return res.end();
  }
  const stop = () => stream?.destroy?.();
  req.on("close", stop);
  res.on("error", stop);
});

router.post("/containers/:id/terminal-ticket", authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  if (!ID_RE.test(id)) return res.status(400).json({ message: "Bad container id" });
  try {
    const info = await docker.getContainer(id).inspect();
    if (!info.State?.Running) return res.status(409).json({ message: "Container is not running" });
  } catch {
    return res.status(404).json({ message: "Container not found" });
  }
  res.json({ ticket: mintTicket("terminal", { id, user: req.user.username }) });
});

// WebSocket terminal: docker exec with a TTY, bridged over /api/terminal.
// Client -> server: {type:"input",data} | {type:"resize",cols,rows}
// Server -> client: raw terminal output.
export function attachTerminal(httpServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  httpServer.on("upgrade", (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      return socket.destroy();
    }
    if (url.pathname !== "/api/terminal") return; // let other upgrades pass
    const data = redeemTicket(url.searchParams.get("ticket") || "", "terminal");
    if (!data) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      return socket.destroy();
    }
    wss.handleUpgrade(req, socket, head, (ws) => bridge(ws, data));
  });

  async function bridge(ws, { id, user }) {
    let execStream;
    let exec;
    try {
      const container = docker.getContainer(id);
      exec = await container.exec({
        Cmd: ["/bin/sh", "-c", "command -v bash >/dev/null 2>&1 && exec bash || exec sh"],
        AttachStdin: true, AttachStdout: true, AttachStderr: true, Tty: true,
        Env: ["TERM=xterm-256color"],
      });
      execStream = await exec.start({ hijack: true, stdin: true, Tty: true });
    } catch (err) {
      ws.send(`\r\n[cannot open shell: ${err.message}]\r\n`);
      return ws.close();
    }
    console.log(`[terminal] ${user} opened shell in ${id}`);
    execStream.on("data", (d) => ws.readyState === 1 && ws.send(d.toString("utf-8")));
    execStream.on("end", () => ws.close());

    ws.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg.type === "input" && typeof msg.data === "string") execStream.write(msg.data);
      else if (msg.type === "resize") {
        const w = Math.min(Math.max(Number(msg.cols) || 80, 10), 500);
        const h = Math.min(Math.max(Number(msg.rows) || 24, 5), 200);
        exec.resize({ w, h }).catch(() => {});
      }
    });
    ws.on("close", () => {
      try { execStream.end(); } catch { /* already closed */ }
      console.log(`[terminal] ${user} closed shell in ${id}`);
    });
  }
}

export default router;

import fs from "fs";
import path from "path";
import { USERS_FILE } from "../config/constants.js";
import { docker } from "./dockerUtils.js";

// Activity log: one JSON object per line in data/activity.jsonl.
// Records who did what. Never records request bodies, so passwords and keys
// can't end up in it.
const FILE = path.join(path.dirname(USERS_FILE), "activity.jsonl");
const MAX_BYTES = 1024 * 1024;
const KEEP_LINES = 3000;
let writes = 0;

function rotate() {
  try {
    if (fs.statSync(FILE).size <= MAX_BYTES) return;
    const lines = fs.readFileSync(FILE, "utf-8").split("\n").filter(Boolean);
    fs.writeFileSync(FILE, lines.slice(-KEEP_LINES).join("\n") + "\n", { mode: 0o600 });
  } catch { /* nothing to rotate yet */ }
}

export function record(entry) {
  try {
    fs.appendFileSync(FILE, JSON.stringify({ t: Date.now(), ...entry }) + "\n", { mode: 0o600 });
    if (++writes % 100 === 0) rotate();
  } catch (err) {
    console.error("[audit]", err.message);
  }
}

export function readActivity({ limit = 100, before = Infinity, user = "", q = "" } = {}) {
  let lines = [];
  try { lines = fs.readFileSync(FILE, "utf-8").split("\n").filter(Boolean); } catch { return []; }
  const out = [];
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
    let e;
    try { e = JSON.parse(lines[i]); } catch { continue; }
    if (e.t >= before) continue;
    if (user && e.user !== user) continue;
    if (q && !`${e.text} ${e.user}`.toLowerCase().includes(q.toLowerCase())) continue;
    out.push(e);
  }
  return out;
}

const shortId = (id) => String(id).slice(0, 12);
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

// (method, path, status, body) -> description, or null to skip.
// Paths are the originalUrl without the query string.
export function describe(method, url, status, body = {}) {
  const ok = status < 400;
  const u = (url.split("?")[0] || "").replace(/\/+$/, "");
  const m = (re) => re.exec(u);
  let r;

  if (method === "POST" && u === "/api/login") {
    const who = typeof body.username === "string" ? body.username.slice(0, 32) : "?";
    return ok ? { text: "Signed in", user: who } : { text: `Failed sign-in for "${who}"`, user: who, force: true };
  }
  if (!ok) return null;

  if (method === "POST" && u === "/api/register") return { text: "Created the first admin account", user: typeof body.username === "string" ? body.username.slice(0, 32) : undefined };
  if (method === "POST" && u === "/api/logout-all") return { text: "Signed out all devices" };
  if (method === "PUT" && u === "/api/me/password") return { text: "Changed own password" };

  if (method === "POST" && u === "/api/users") return { text: `Created user "${body.username}" (${body.role || "Viewer"})` };
  if (method === "DELETE" && (r = m(/^\/api\/users\/([^/]+)$/))) return { text: "Deleted a user", target: r[1] };
  if (method === "PUT" && (r = m(/^\/api\/users\/([^/]+)\/role$/))) return { text: `Changed a user's role to ${body.role}`, target: r[1] };
  if (method === "PUT" && (r = m(/^\/api\/users\/([^/]+)\/password$/))) return { text: "Reset a user's password", target: r[1] };

  if (method === "POST" && u === "/api/stacks") return { text: `Created stack "${body.name}"`, target: body.name };
  if (method === "PUT" && (r = m(/^\/api\/stacks\/([^/]+)$/))) return { text: `Saved stack "${dec(r[1])}"${body.deploy ? " and deployed it" : ""}`, target: dec(r[1]) };
  if (method === "DELETE" && (r = m(/^\/api\/stacks\/([^/]+)$/))) return { text: `Deleted stack "${dec(r[1])}"`, target: dec(r[1]) };
  if (method === "POST" && (r = m(/^\/api\/stacks\/([^/]+)\/(up|down|restart|stop|start|pull|update)$/))) return { text: `Stack "${dec(r[1])}": ${r[2]}`, target: dec(r[1]) };

  if (method === "POST" && u === "/api/push/subscribe") return { text: "Turned on phone notifications for a device" };
  if (method === "POST" && u === "/api/push/unsubscribe") return { text: "Turned off phone notifications for a device" };
  if (method === "POST" && u === "/api/schedules") return { text: `Created scheduled task "${body.name || body.action}"` };
  if (method === "PUT" && u.startsWith("/api/schedules/")) return { text: "Edited a scheduled task" };
  if (method === "DELETE" && u.startsWith("/api/schedules/")) return { text: "Deleted a scheduled task" };
  if (method === "POST" && /^\/api\/schedules\/[^/]+\/run$/.test(u)) return { text: "Ran a scheduled task now" };
  if (method === "POST" && u === "/api/backups/run") return { text: "Started a backup" };
  if (method === "PUT" && u === "/api/backups/config") return { text: "Changed backup settings" };
  if (method === "POST" && u === "/api/updates/apply") return { text: `Ran updates${Array.isArray(body.stacks) && body.stacks.length ? ` for ${body.stacks.length} stack(s)` : ""}${body.self ? " and updated this app" : ""}` };
  if (method === "POST" && (r = m(/^\/api\/containers\/([^/]+)\/terminal-ticket$/))) return { text: "Opened a shell in a container", container: r[1] };
  if (method === "POST" && u === "/api/docker/images/prune") return { text: body.all === true ? "Pruned all unused images" : "Pruned untagged images" };
  if (method === "POST" && u === "/api/docker/networks/prune") return { text: "Pruned unused networks" };
  if (method === "POST" && u === "/api/docker/volumes/remove-unused") return { text: `Removed unused volumes (${Array.isArray(body.names) ? body.names.length : 0} requested)` };
  if (method === "DELETE" && (r = m(/^\/api\/docker\/(images|volumes|networks)\/([^/]+)$/))) {
    const kind = { images: "image", volumes: "volume", networks: "network" }[r[1]];
    return { text: `Removed ${kind}: ${r[1] === "images" ? shortId(dec(r[2]).replace("sha256:", "")) : dec(r[2])}`, target: dec(r[2]) };
  }
  if (method === "POST" && (r = m(/^\/api\/containers\/([^/]+)\/(start|stop|restart)$/))) return { text: `Container ${r[2]}`, container: r[1] };

  if (method === "POST" && (r = m(/^\/api\/files\/(mkdir|rename|delete|move|copy)$/))) {
    const verb = { mkdir: "Created folder", rename: "Renamed", delete: "Deleted (to trash)", move: "Moved", copy: "Copied" }[r[1]];
    return { text: `${verb}: ${body.name || body.path || ""}`.trim() };
  }
  if (method === "POST" && u === "/api/files/empty-trash") return { text: "Emptied the trash (permanently erased)" };
  if (method === "PUT" && u === "/api/files/upload") return { text: "Uploaded a file" };
  if (method === "PUT" && u === "/api/files/text") return { text: `Edited file: ${body.path || ""}` };

  if (method === "PUT" && u === "/api/homepage") return { text: "Changed overview settings (widgets, monitors, alerts)" };
  if (method === "PUT" && u === "/api/settings") return { text: "Changed dashboard settings" };
  if (method === "POST" && u === "/api/services") return { text: "Added a custom service" };
  if (method === "POST" && u === "/api/remount") return { text: "Tried to remount a drive" };
  if (method === "PUT" && u === "/api/services/order") return { text: "Reordered the apps on Home" };
  if (method === "PUT" && u.startsWith("/api/services/")) return { text: "Edited a service" };
  if (method === "DELETE" && u.startsWith("/api/services/")) return { text: "Removed a service" };
  return null;
}

async function containerName(id) {
  try {
    const info = await Promise.race([docker.getContainer(id).inspect(), new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), 800))]);
    return info.Name.replace(/^\//, "");
  } catch {
    return shortId(id);
  }
}

// Express middleware: logs successful changes (and failed sign-ins) after the response is sent.
export function auditMiddleware(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  const body = req.body && typeof req.body === "object" ? req.body : {};
  res.on("finish", async () => {
    try {
      const d = describe(req.method, req.originalUrl, res.statusCode, body);
      if (!d) return;
      let text = d.text;
      if (d.container) text = `${text}: ${await containerName(d.container)}`;
      record({
        user: d.user || req.user?.username || "unknown",
        ip: req.ip,
        text,
        ...(d.target ? { target: String(d.target).slice(0, 80) } : {}),
        ...(d.force ? { failed: true } : {}),
      });
    } catch { /* logging must never affect a request */ }
  });
  next();
}

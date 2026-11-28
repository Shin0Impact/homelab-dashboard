import express from "express";
import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import { authenticateToken, requireAdmin } from "./auth.js";
import { mintTicket, redeemTicket } from "../helpers/tickets.js";

const router = express.Router();

// FILE_ROOTS="/opt/appdata=App data,/mnt/4TB1=4TB Drive". Only these trees
// are reachable; every path is resolved and checked against its root.
const ROOTS = (process.env.FILE_ROOTS || "/opt/appdata=App data,/mnt/4TB1=4TB Drive")
  .split(",").map((s) => s.trim()).filter(Boolean)
  .map((e) => {
    const [p, ...l] = e.split("=");
    return { path: path.resolve(p.trim()), label: l.join("=").trim() || p.trim() };
  })
  .filter((r) => fs.existsSync(r.path));

function resolveSafe(rootIdx, rel = "/", { mustExist = true } = {}) {
  const root = ROOTS[Number(rootIdx)];
  if (!root) throw httpError(400, "Unknown root");
  if (typeof rel !== "string" || rel.includes("\0")) throw httpError(400, "Bad path");
  const full = path.resolve(root.path, "." + path.sep + rel);
  const rootReal = fs.realpathSync(root.path);
  const inside = (p) => p === rootReal || p.startsWith(rootReal + path.sep);
  let real;
  try {
    real = fs.realpathSync(full);
  } catch {
    if (mustExist) throw httpError(404, "Not found");
    // New file: its parent must exist and resolve inside the root.
    real = path.join(fs.realpathSync(path.dirname(full)), path.basename(full));
  }
  if (!inside(real)) throw httpError(403, "Outside allowed folders");
  return { root, full: real, rootReal };
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}
const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (!res.headersSent) res.status(err.status || 500).json({ message: err.message });
    else res.end();
  }
};
const validName = (n) => typeof n === "string" && n && n.length < 256 && !/[\\/\0]/.test(n) && n !== "." && n !== "..";

router.use("/files", (req, res, next) => {
  // Downloads authenticate with a one-time ticket instead of a header.
  if (req.path === "/download" || req.path === "/media") return next();
  return authenticateToken(req, res, (e) => (e ? next(e) : requireAdmin(req, res, next)));
});

router.get("/files/roots", (req, res) => {
  res.json(ROOTS.map((r, i) => ({ index: i, label: r.label, path: r.path })));
});

router.get("/files/list", wrap(async (req, res) => {
  const { full, rootReal } = resolveSafe(req.query.root, req.query.path || "/");
  const st = fs.statSync(full);
  if (!st.isDirectory()) throw httpError(400, "Not a directory");
  const entries = [];
  for (const d of fs.readdirSync(full, { withFileTypes: true })) {
    try {
      const s = fs.statSync(path.join(full, d.name));
      entries.push({ name: d.name, dir: s.isDirectory(), size: s.isDirectory() ? null : s.size, mtime: s.mtimeMs });
    } catch {
      entries.push({ name: d.name, dir: false, size: null, mtime: 0, broken: true });
    }
  }
  entries.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  res.json({ path: "/" + path.relative(rootReal, full).split(path.sep).join("/"), entries });
}));

router.post("/files/mkdir", wrap(async (req, res) => {
  const { root, path: rel, name } = req.body || {};
  if (!validName(name)) throw httpError(400, "Invalid folder name");
  const { full } = resolveSafe(root, rel || "/");
  const target = path.join(full, name);
  if (fs.existsSync(target)) throw httpError(409, "Already exists");
  fs.mkdirSync(target);
  res.status(201).json({ ok: true });
}));

router.post("/files/rename", wrap(async (req, res) => {
  const { root, path: rel, newName } = req.body || {};
  if (!validName(newName)) throw httpError(400, "Invalid name");
  const { full, rootReal } = resolveSafe(root, rel);
  if (full === rootReal) throw httpError(400, "Can't rename a root");
  const target = path.join(path.dirname(full), newName);
  if (fs.existsSync(target)) throw httpError(409, "Already exists");
  fs.renameSync(full, target);
  res.json({ ok: true });
}));

// Deleting = moving into <root>/.trash (same filesystem, instant, undoable).
router.post("/files/delete", wrap(async (req, res) => {
  const { root, path: rel } = req.body || {};
  const { full, rootReal } = resolveSafe(root, rel);
  if (full === rootReal) throw httpError(400, "Can't delete a root");
  const trash = path.join(rootReal, ".trash");
  if (full === trash || full.startsWith(trash + path.sep)) throw httpError(400, "Already in trash — remove it from the host shell");
  fs.mkdirSync(trash, { recursive: true });
  fs.renameSync(full, path.join(trash, `${Date.now()}-${path.basename(full)}`));
  res.json({ ok: true, message: "Moved to .trash" });
}));

// Raw-body upload: PUT /files/upload?root=0&path=/dir&name=file.bin
router.put("/files/upload", wrap(async (req, res) => {
  const { root, path: rel, name, overwrite } = req.query;
  if (!validName(name)) throw httpError(400, "Invalid file name");
  const { full } = resolveSafe(root, rel || "/");
  if (!fs.statSync(full).isDirectory()) throw httpError(400, "Target is not a directory");
  const target = path.join(full, name);
  if (fs.existsSync(target) && overwrite !== "1") throw httpError(409, "File exists");
  const tmp = `${target}.${process.pid}.part`;
  try {
    await pipeline(req, fs.createWriteStream(tmp, { mode: 0o644 }));
    fs.renameSync(tmp, target);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
  res.status(201).json({ ok: true });
}));

router.post("/files/download-ticket", wrap(async (req, res) => {
  const { root, path: rel } = req.body || {};
  const { full } = resolveSafe(root, rel);
  if (!fs.statSync(full).isFile()) throw httpError(400, "Not a file");
  res.json({ ticket: mintTicket("download", { full }) });
}));

router.get("/files/download", wrap(async (req, res) => {
  const data = redeemTicket(String(req.query.ticket || ""), "download");
  if (!data) throw httpError(401, "Invalid or expired download link");
  res.download(data.full, path.basename(data.full));
}));

// ---- In-browser preview (images, video, audio, PDF, text) ----
// Only a fixed set of types is served inline. HTML/SVG/JS are never rendered
// from this origin, so a stray file can't run script against the dashboard.
const MEDIA_TYPES = {
  jpg: ["image", "image/jpeg"], jpeg: ["image", "image/jpeg"], png: ["image", "image/png"],
  gif: ["image", "image/gif"], webp: ["image", "image/webp"], avif: ["image", "image/avif"], bmp: ["image", "image/bmp"],
  mp4: ["video", "video/mp4"], m4v: ["video", "video/mp4"], webm: ["video", "video/webm"],
  mkv: ["video", "video/x-matroska"], mov: ["video", "video/quicktime"], ogv: ["video", "video/ogg"],
  mp3: ["audio", "audio/mpeg"], flac: ["audio", "audio/flac"], wav: ["audio", "audio/wav"],
  ogg: ["audio", "audio/ogg"], opus: ["audio", "audio/ogg"], m4a: ["audio", "audio/mp4"], aac: ["audio", "audio/aac"],
  pdf: ["pdf", "application/pdf"],
};
const TEXT_EXT = new Set(["txt", "md", "log", "json", "yaml", "yml", "toml", "ini", "conf", "env", "csv", "xml", "sh", "js", "ts", "py", "css", "html", "srt", "nfo"]);
const TEXT_MAX = 2 * 1024 * 1024;
const MEDIA_TTL = 6 * 60 * 60 * 1000;

router.post("/files/media-ticket", wrap(async (req, res) => {
  const { root, path: rel } = req.body || {};
  const { full } = resolveSafe(root, rel);
  const st = fs.statSync(full);
  if (!st.isFile()) throw httpError(400, "Not a file");
  const ext = path.extname(full).slice(1).toLowerCase();
  let kind, mime;
  if (MEDIA_TYPES[ext]) [kind, mime] = MEDIA_TYPES[ext];
  else if (TEXT_EXT.has(ext)) {
    if (st.size > TEXT_MAX) throw httpError(413, "Too large to preview, download it instead");
    kind = "text";
    mime = "text/plain; charset=utf-8";
  } else throw httpError(415, "No preview for this file type");
  res.json({ ticket: mintTicket("media", { full, mime }, MEDIA_TTL, true), kind });
}));

router.get("/files/media", wrap(async (req, res) => {
  const data = redeemTicket(String(req.query.ticket || ""), "media");
  if (!data) throw httpError(401, "Preview link expired");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, max-age=3600");
  // sendFile handles Range requests, so seeking in video/audio works.
  res.sendFile(data.full, { headers: { "Content-Type": data.mime, "Content-Disposition": "inline" }, dotfiles: "allow" }, (err) => {
    if (err && !res.headersSent) res.status(err.status || 500).end();
  });
}));

export default router;

import express from "express";
import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import { ZipArchive } from "archiver";
import { authenticateToken, requireAdmin } from "./auth.js";
import { mintTicket, redeemTicket } from "../helpers/tickets.js";
import { getFeatures } from "../helpers/storage.js";
import { HOSTFS } from "../config/constants.js";

const router = express.Router();

// The System drive can be browsed by default. Changing it is a separate switch in
// Settings, off until an admin turns it on.
const READ_ONLY_POSTS = new Set(["/files/download-ticket", "/files/zip-ticket", "/files/media-ticket"]);
router.use("/files", (req, res, next) => {
  if (req.method === "GET" || READ_ONLY_POSTS.has(req.path === "/" ? "" : "/files" + req.path)) return next();
  const idx = Number((req.body && req.body.root) ?? req.query.root);
  if (ROOTS[idx]?.system && !getFeatures().hostfsWrite) {
    return res.status(403).json({ message: "The System drive is read-only. Turn on changes in Settings, Features." });
  }
  next();
});

// FILE_ROOTS="/opt/appdata=App data". Only these trees
// are reachable; every path is resolved and checked against its root.
const ROOTS = (process.env.FILE_ROOTS || "/opt/appdata=App data")
  .split(",").map((s) => s.trim()).filter(Boolean)
  .map((e) => {
    const [p, ...l] = e.split("=");
    return { path: path.resolve(p.trim()), label: l.join("=").trim() || p.trim() };
  })
  .filter((r) => fs.existsSync(r.path));

// Mount the host's / at /hostfs in compose and the whole server shows up as a
// "System" root. Admins only, like every other root. Deleting still goes to .trash.
if (fs.existsSync(HOSTFS) && !ROOTS.some((r) => r.path === path.resolve(HOSTFS))) ROOTS.push({ path: path.resolve(HOSTFS), label: "System", system: true });

function resolveSafe(rootIdx, rel = "/", { mustExist = true } = {}) {
  const root = ROOTS[Number(rootIdx)];
  if (!root) throw httpError(400, "Unknown root");
  if (root.system && !getFeatures().hostfs) throw httpError(403, "The System drive is turned off in Settings");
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
  if (["/download", "/media", "/zip"].includes(req.path)) return next();
  return authenticateToken(req, res, (e) => (e ? next(e) : requireAdmin(req, res, next)));
});

router.get("/files/roots", (req, res) => {
  const on = getFeatures().hostfs;
  res.json(ROOTS.map((r, i) => ({ index: i, label: r.label, path: r.path, system: !!r.system })).filter((r) => on || !r.system));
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

// Creates a file or folder at a full path inside a root, making any missing folders on the way.
router.post("/files/create", wrap(async (req, res) => {
  const { root: idx, path: rel, type } = req.body || {};
  if (type !== "file" && type !== "folder") throw httpError(400, "type must be file or folder");
  if (typeof rel !== "string" || rel.includes("\0")) throw httpError(400, "Bad path");
  const parts = rel.split("/").filter(Boolean);
  if (!parts.length) throw httpError(400, "Enter a name");
  if (parts.some((p) => !validName(p))) throw httpError(400, "That path has an invalid name in it");
  if (type === "file" && rel.endsWith("/")) throw httpError(400, "A file name cannot end with a slash");
  const { rootReal } = resolveSafe(idx, "/");
  const inside = (p) => p === rootReal || p.startsWith(rootReal + path.sep);
  // The deepest folder that exists must resolve inside the root, then the rest is created under it.
  let base = rootReal;
  let i = 0;
  for (; i < parts.length; i++) {
    const next = path.join(base, parts[i]);
    let real;
    try { real = fs.realpathSync(next); } catch { break; }
    if (!inside(real)) throw httpError(403, "Outside allowed folders");
    if (i < parts.length - 1 && !fs.statSync(real).isDirectory()) throw httpError(409, `${parts.slice(0, i + 1).join("/")} is a file, not a folder`);
    if (i === parts.length - 1) throw httpError(409, "Already exists");
    base = real;
  }
  const rest = parts.slice(i);
  const target = path.join(base, ...rest);
  if (!inside(target)) throw httpError(403, "Outside allowed folders");
  if (type === "folder") fs.mkdirSync(target, { recursive: true });
  else {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, "", { flag: "wx" });
  }
  res.status(201).json({ ok: true, path: "/" + path.relative(rootReal, target).split(path.sep).join("/") });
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
  if (full === trash || full.startsWith(trash + path.sep)) throw httpError(400, "Already in trash, remove it from the host shell");
  fs.mkdirSync(trash, { recursive: true });
  fs.renameSync(full, path.join(trash, `${Date.now()}-${path.basename(full)}`));
  res.json({ ok: true, message: "Moved to .trash" });
}));

// The trash is the one place files are really erased, and only on request.
function trashDir(root) {
  const { rootReal } = resolveSafe(root, "/");
  const trash = path.join(rootReal, ".trash");
  let st;
  try { st = fs.lstatSync(trash); } catch { return { trash, exists: false }; }
  if (!st.isDirectory()) throw httpError(400, ".trash is not a folder");
  return { trash, exists: true };
}

router.get("/files/trash", wrap(async (req, res) => {
  const { trash, exists } = trashDir(req.query.root);
  if (!exists) return res.json({ items: 0, bytes: 0 });
  let bytes = 0, steps = 0, capped = false;
  const walk = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (++steps > 200000) { capped = true; return; }
      const full = path.join(dir, d.name);
      if (d.isDirectory()) walk(full);
      else { try { bytes += fs.lstatSync(full).size; } catch { /* vanished */ } }
      if (capped) return;
    }
  };
  walk(trash);
  res.json({ items: fs.readdirSync(trash).length, bytes, capped });
}));

router.post("/files/empty-trash", wrap(async (req, res) => {
  const { trash, exists } = trashDir(req.body?.root);
  if (!exists) return res.json({ ok: true, removed: 0 });
  let removed = 0;
  for (const name of fs.readdirSync(trash)) {
    fs.rmSync(path.join(trash, name), { recursive: true, force: true });
    removed++;
  }
  res.json({ ok: true, removed, message: removed ? `Erased ${removed} item${removed === 1 ? "" : "s"}` : "Trash was already empty" });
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

// ---- Move / copy (within one drive) ----
function destPath(root, destRel, srcFull, rootReal) {
  const { full: destDir } = resolveSafe(root, destRel || "/");
  if (!fs.statSync(destDir).isDirectory()) throw httpError(400, "Destination is not a folder");
  const target = path.join(destDir, path.basename(srcFull));
  if (destDir === srcFull || destDir.startsWith(srcFull + path.sep)) throw httpError(400, "Can't put a folder inside itself");
  const trash = path.join(rootReal, ".trash");
  if (destDir === trash || destDir.startsWith(trash + path.sep)) throw httpError(400, "Use delete to move things to the trash");
  if (fs.existsSync(target)) throw httpError(409, `"${path.basename(srcFull)}" already exists in the destination`);
  return target;
}

router.post("/files/move", wrap(async (req, res) => {
  const { root, path: rel, dest } = req.body || {};
  const { full, rootReal } = resolveSafe(root, rel);
  if (full === rootReal) throw httpError(400, "Can't move a root");
  const target = destPath(root, dest, full, rootReal);
  fs.renameSync(full, target);
  res.json({ ok: true });
}));

router.post("/files/copy", wrap(async (req, res) => {
  const { root, path: rel, dest } = req.body || {};
  const { full, rootReal } = resolveSafe(root, rel);
  if (full === rootReal) throw httpError(400, "Can't copy a root");
  const target = destPath(root, dest, full, rootReal);
  await fs.promises.cp(full, target, { recursive: true, errorOnExist: true, force: false });
  res.status(201).json({ ok: true });
}));

// ---- Small text editor ----
const EDIT_MAX = 1024 * 1024;
router.get("/files/text", wrap(async (req, res) => {
  const { full } = resolveSafe(req.query.root, req.query.path);
  const st = fs.statSync(full);
  if (!st.isFile()) throw httpError(400, "Not a file");
  if (st.size > EDIT_MAX) throw httpError(413, "Too large to edit here (1 MB max)");
  const buf = fs.readFileSync(full);
  if (buf.includes(0)) throw httpError(415, "This looks like a binary file");
  res.json({ content: buf.toString("utf-8"), mtime: st.mtimeMs });
}));

router.put("/files/text", wrap(async (req, res) => {
  const { root, path: rel, content, mtime } = req.body || {};
  if (typeof content !== "string" || Buffer.byteLength(content) > EDIT_MAX) throw httpError(400, "Content missing or over 1 MB");
  const { full } = resolveSafe(root, rel);
  const st = fs.statSync(full);
  if (!st.isFile()) throw httpError(400, "Not a file");
  // Don't clobber a change made elsewhere since the file was opened.
  if (typeof mtime === "number" && Math.abs(st.mtimeMs - mtime) > 1) throw httpError(409, "The file changed on disk. Reopen it to see the latest version.");
  const tmp = `${full}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, content, { mode: st.mode & 0o777 });
  try { fs.chownSync(tmp, st.uid, st.gid); } catch { /* not permitted: keep current owner */ }
  fs.renameSync(tmp, full);
  res.json({ ok: true, mtime: fs.statSync(full).mtimeMs });
}));

// ---- Folder as zip ----
router.post("/files/zip-ticket", wrap(async (req, res) => {
  const { root, path: rel } = req.body || {};
  const { full } = resolveSafe(root, rel);
  if (!fs.statSync(full).isDirectory()) throw httpError(400, "Not a folder");
  res.json({ ticket: mintTicket("zip", { full }) });
}));

router.get("/files/zip", wrap(async (req, res) => {
  const data = redeemTicket(String(req.query.ticket || ""), "zip");
  if (!data) throw httpError(401, "Invalid or expired download link");
  const name = (path.basename(data.full) || "folder").replace(/[^\w.-]+/g, "_");
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${name}.zip"`);
  const zip = new ZipArchive({ zlib: { level: 1 } }); // media is already compressed
  zip.on("error", () => res.destroy());
  res.on("close", () => zip.abort());
  zip.pipe(res);
  zip.directory(data.full, name);
  await zip.finalize();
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

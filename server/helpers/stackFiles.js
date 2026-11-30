import fs from "fs";
import path from "path";
import os from "os";
import { spawn } from "child_process";
import { STACKS_DIR, SELF_STACK } from "../config/constants.js";
import { docker } from "./dockerUtils.js";
import { execFileAsync } from "./sysInfo.js";

export const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const COMPOSE_NAMES = ["compose.yaml", "compose.yml", "docker-compose.yml", "docker-compose.yaml"];
export const MAX_FILE_BYTES = 512 * 1024;
export const ACTIONS = ["up", "down", "restart", "stop", "start", "pull", "update"];
// Actions that would kill this very process mid-request.
export const SELF_UNSAFE = new Set(["down", "restart", "stop", "update", "up"]);

export const busy = new Set();

export function stackDir(name) {
  if (!NAME_RE.test(name)) return null;
  const dir = path.join(STACKS_DIR, name);
  // Never follow a symlink out of the stacks root.
  try {
    const real = fs.realpathSync(dir);
    if (path.dirname(real) !== fs.realpathSync(STACKS_DIR)) return null;
  } catch {
    /* dir may not exist yet (create) */
  }
  return dir;
}

export function findComposeFile(dir) {
  for (const n of COMPOSE_NAMES) {
    const p = path.join(dir, n);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function readText(p) {
  try {
    return fs.readFileSync(p, "utf-8");
  } catch {
    return "";
  }
}

export function writeAtomic(p, content, mode = 0o644) {
  const tmp = `${p}.${process.pid}.tmp`;
  // Keep the owner and permissions of a file that is already there. The server runs
  // as root, and a rewritten file must not turn root-only for the person who owns it.
  let old = null;
  try { old = fs.statSync(p); } catch { /* new file */ }
  fs.writeFileSync(tmp, content, { mode: old ? old.mode & 0o777 : mode });
  if (old) { try { fs.chownSync(tmp, old.uid, old.gid); } catch { /* not allowed, keep ours */ } }
  fs.renameSync(tmp, p);
}

export function validateContent(compose, env) {
  if (typeof compose !== "string" || !compose.trim()) return "Compose content is empty";
  if (Buffer.byteLength(compose) > MAX_FILE_BYTES) return "Compose file too large";
  if (env !== undefined && (typeof env !== "string" || Buffer.byteLength(env) > MAX_FILE_BYTES)) {
    return "Invalid or oversized .env";
  }
  return null;
}

// `docker compose config -q` parses and validates without touching anything.
export async function lintCompose(dir, composeText, envText) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "stack-lint-"));
  try {
    const f = path.join(tmpDir, "compose.yaml");
    fs.writeFileSync(f, composeText);
    const args = ["compose", "-f", f, "--project-directory", dir];
    if (envText !== undefined) {
      const e = path.join(tmpDir, ".env");
      fs.writeFileSync(e, envText);
      args.push("--env-file", e);
    }
    await execFileAsync("docker", [...args, "config", "-q"], { timeout: 30000 });
    return null;
  } catch (err) {
    return (err.stderr || err.message || "Invalid compose file").toString().trim();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function streamDocker(res, dir, name, args) {
  return new Promise((resolve) => {
    const child = spawn("docker", ["compose", "-p", name, ...args], {
      cwd: dir,
      env: { ...process.env, COMPOSE_ANSI: "never", NO_COLOR: "1" },
    });
    const killer = setTimeout(() => child.kill("SIGTERM"), 15 * 60 * 1000);
    const write = (d) => {
      if (!res.writableEnded) res.write(d);
    };
    child.stdout.on("data", write);
    child.stderr.on("data", write);
    child.on("error", (e) => {
      write(`\n[error] ${e.message}\n`);
      clearTimeout(killer);
      resolve(1);
    });
    child.on("close", (code) => {
      clearTimeout(killer);
      resolve(code ?? 1);
    });
  });
}

export async function projectStatus() {
  const map = new Map();
  try {
    const containers = await docker.listContainers({ all: true });
    for (const c of containers) {
      const p = c.Labels?.["com.docker.compose.project"];
      if (!p) continue;
      const s = map.get(p) || { total: 0, running: 0, images: [], workingDir: c.Labels["com.docker.compose.project.working_dir"] };
      s.total += 1;
      if (c.Image) s.images.push(c.Image);
      if (c.State === "running") s.running += 1;
      map.set(p, s);
    }
  } catch {
    /* docker unavailable */
  }
  return map;
}


export async function resolveStackDir(name) {
  let dir = stackDir(name);
  if (dir && fs.existsSync(dir) && findComposeFile(dir)) return dir;
  const info = (await projectStatus()).get(name);
  if (NAME_RE.test(name) && info?.workingDir && fs.existsSync(info.workingDir)) return info.workingDir;
  return null;
}

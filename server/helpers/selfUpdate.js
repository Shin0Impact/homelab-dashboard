import fs from "fs";
import path from "path";
import { docker } from "./dockerUtils.js";
import { SELF_STACK, STACKS_DIR } from "../config/constants.js";
import { getGithubToken } from "./storage.js";
import { checkImage } from "./registry.js";

// Lets the dashboard update itself. A container can't recreate itself, so it
// starts a short-lived helper container (same image, so it has docker + compose)
// which waits a few seconds, rebuilds or pulls, and recreates this container.
// If the build or pull fails, nothing is recreated and the old version keeps running.

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

export const detectMode = (composeText) => (/^\s+build:/m.test(composeText || "") ? "build" : "pull");

export function repoFromCompose(composeText) {
  const m = /github\.com[/:]([^/\s]+)\/([^/\s#.]+?)(?:\.git)?(?:#([\w./-]+))?(?:\s|$|["'])/.exec(composeText || "");
  if (m) return { owner: m[1], repo: m[2], branch: m[3] || "" };
  const env = (process.env.UPDATE_REPO || "").split("/");
  if (env.length === 2) return { owner: env[0], repo: env[1], branch: process.env.UPDATE_BRANCH || "" };
  return null;
}

// Compose renames the old container to <id>_<name> while it recreates it. If an earlier
// run died half way, that stopped copy stays and blocks the next rename. Remove only
// stopped containers of this project that carry that prefix.
export function tidyLeftovers(project) {
  const find = `docker ps -a --filter ${q(`label=com.docker.compose.project=${project}`)} --filter status=exited --filter status=created --filter status=dead --format '{{.Names}}'`;
  return `${find} | grep -E '^[0-9a-f]{12}_' | while read -r n; do docker rm "$n" >/dev/null && echo "removed leftover container $n"; done; true`;
}

export function buildScript({ mode, project, file, service, logFile }) {
  const base = `docker compose -p ${q(project)} -f ${q(file)}`;
  const first = mode === "build" ? `${base} build --no-cache ${q(service)}` : `${base} pull ${q(service)}`;
  return [
    "sleep 3",
    `exec >> ${q(logFile)} 2>&1`,
    `echo "== $(date -u +%FT%TZ) self-update start (${mode})"`,
    tidyLeftovers(project),
    `if ${first} && ${base} up -d --force-recreate ${q(service)}; then echo "== done"; else echo "== FAILED, the running version was left alone"; fi`,
  ].join("\n");
}

// Applies an edited compose file to the dashboard itself. The previous file was kept
// as <file>.prev (and .env.prev); if the new one fails to start, they are put back.
export function applyScript({ project, file, service, logFile }) {
  const base = `docker compose -p ${q(project)} -f ${q(file)}`;
  const dir = path.dirname(file);
  const up = `${base} up -d --force-recreate ${q(service)}`;
  return [
    "sleep 3",
    `exec >> ${q(logFile)} 2>&1`,
    `echo "== $(date -u +%FT%TZ) apply compose changes"`,
    tidyLeftovers(project),
    `if ${up}; then echo "== done"; else`,
    `  echo "== FAILED, putting the previous compose file back"`,
    `  cp ${q(file + ".prev")} ${q(file)}`,
    `  [ -f ${q(path.join(dir, ".env.prev"))} ] && cp ${q(path.join(dir, ".env.prev"))} ${q(path.join(dir, ".env"))}`,
    `  ${up} && echo "== previous version running again"`,
    "fi",
  ].join("\n");
}

// The compose label can be missing or point somewhere this container can't see
// (e.g. the stack was started by another tool). Fall back to the Dockge layout.
export function locateComposeFile(labelFile, stacksDir, stack, exists = fs.existsSync) {
  if (labelFile && exists(labelFile)) return labelFile;
  for (const name of ["compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml"]) {
    const f = path.join(stacksDir, stack, name);
    if (exists(f)) return f;
  }
  return labelFile || "";
}

export async function findSelf() {
  const list = await docker.listContainers({ all: true });
  const c = list.find((x) => x.Labels?.["com.docker.compose.project"] === SELF_STACK && x.State === "running")
    || list.find((x) => x.Names?.some((n) => n.replace(/^\//, "") === (process.env.SELF_CONTAINER || "homelab-dashboard")));
  if (!c) return null;
  const labelFile = (c.Labels["com.docker.compose.project.config_files"] || "").split(",")[0];
  const file = locateComposeFile(labelFile, STACKS_DIR, SELF_STACK);
  return {
    id: c.Id, imageId: c.ImageID, image: c.Image,
    project: c.Labels["com.docker.compose.project"] || SELF_STACK,
    service: c.Labels["com.docker.compose.service"] || "homelab-dashboard",
    workdir: c.Labels["com.docker.compose.project.working_dir"] || (file ? path.dirname(file) : ""),
    file,
  };
}

const readFileSafe = (p) => { try { return fs.readFileSync(p, "utf-8"); } catch { return ""; } };

// GitHub allows 60 anonymous requests an hour per address. Ask at most every 30
// minutes, send the saved ETag so an unchanged answer (304) costs nothing, and
// use a saved token when there is one (5000 an hour). When limited, keep the last answer.
const COMMIT_TTL_MS = 30 * 60 * 1000;
const commitCache = new Map();

export function resetCommitCache() { commitCache.clear(); }

// force skips the 30 minute memory but still sends the saved ETag, so GitHub answers 304 when nothing changed.
export async function latestCommit(repo, fetchImpl, force = false) {
  const branch = repo.branch || "HEAD";
  const key = `${repo.owner}/${repo.repo}#${branch}`;
  const hit = commitCache.get(key);
  if (!force && hit && Date.now() - hit.at < COMMIT_TTL_MS) return hit.body;
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "homelab-os" };
  const token = (getGithubToken() || process.env.GITHUB_TOKEN || "").trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (hit?.etag) headers["If-None-Match"] = hit.etag;
  const res = await fetchImpl(`https://api.github.com/repos/${repo.owner}/${repo.repo}/commits/${encodeURIComponent(branch)}`, { headers });
  if (res.status === 304 && hit) { hit.at = Date.now(); return hit.body; }
  if (!res.ok) {
    const limited = (res.status === 403 || res.status === 429) && res.headers?.get?.("x-ratelimit-remaining") === "0";
    if (hit) { hit.at = Date.now() - COMMIT_TTL_MS + 5 * 60 * 1000; return hit.body; }
    if (limited) {
      const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
      const when = reset ? ` Try again after ${new Date(reset).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.` : "";
      throw new Error(`GitHub is limiting requests from this server.${when}${token ? "" : " Adding a GitHub token in Settings raises the limit."}`);
    }
    throw new Error(`GitHub answered ${res.status}`);
  }
  const body = await res.json();
  commitCache.set(key, { body, etag: res.headers?.get?.("etag") || "", at: Date.now() });
  return body;
}

export async function selfStatus(fetchImpl = fetch, { force = false } = {}) {
  const self = await findSelf();
  if (!self) return { canUpdate: false, reason: "Could not find this app's own container. Is it started by compose?" };
  if (!self.file || !fs.existsSync(self.file)) {
    return { canUpdate: false, reason: `The compose file (${self.file || "unknown"}) isn't visible inside the container. Mount /opt/stacks at the same path.` };
  }
  const compose = readFileSafe(self.file);
  const mode = detectMode(compose);
  let created = null;
  try { created = (await docker.getImage(self.imageId).inspect()).Created; } catch { /* unknown */ }
  const out = { canUpdate: true, mode, image: self.image, builtAt: created, available: false, latest: null };

  try {
    if (mode === "pull") {
      const info = await docker.getImage(self.imageId).inspect();
      const r = await checkImage(self.image, info.RepoDigests, fetchImpl);
      out.available = r.status === "update";
      if (r.status === "unknown") out.note = r.reason;
    } else {
      const repo = repoFromCompose(compose);
      if (!repo) { out.note = "No GitHub repository found in the compose file, so I can't tell if there's a newer version."; return out; }
      const j = await latestCommit(repo, fetchImpl, force);
      const date = j.commit?.committer?.date || j.commit?.author?.date;
      out.latest = { sha: String(j.sha || "").slice(0, 7), date, message: String(j.commit?.message || "").split("\n")[0].slice(0, 100) };
      out.available = Boolean(created && date && Date.parse(date) > Date.parse(created) + 60_000);
    }
  } catch (err) {
    out.note = `Couldn't check for a new version: ${err.message}`;
  }
  return out;
}

export async function startSelfUpdate() {
  const self = await findSelf();
  if (!self) throw new Error("Could not find this app's own container");
  if (!self.file || !fs.existsSync(self.file)) throw new Error("The compose file isn't visible inside the container");
  const mode = detectMode(readFileSafe(self.file));
  const logFile = path.join(self.workdir, ".self-update.log");
  const script = buildScript({ mode, project: self.project, file: self.file, service: self.service, logFile });
  const helper = await docker.createContainer({
    Image: self.imageId,
    name: `${self.project}-updater-${Date.now()}`,
    Entrypoint: ["sh", "-c"],
    Cmd: [script],
    User: "0",
    HostConfig: {
      AutoRemove: true,
      Binds: ["/var/run/docker.sock:/var/run/docker.sock", `${self.workdir}:${self.workdir}`],
    },
    Labels: { "homelab.role": "self-updater" },
  });
  await helper.start();
  return { mode };
}

export async function startSelfApply() {
  const self = await findSelf();
  if (!self) throw new Error("Could not find this app's own container");
  if (!self.file || !fs.existsSync(self.file)) throw new Error("The compose file isn't visible inside the container");
  const logFile = path.join(self.workdir, ".self-update.log");
  const script = applyScript({ project: self.project, file: self.file, service: self.service, logFile });
  const helper = await docker.createContainer({
    Image: self.imageId,
    name: `${self.project}-apply-${Date.now()}`,
    Entrypoint: ["sh", "-c"],
    Cmd: [script],
    User: "0",
    HostConfig: {
      AutoRemove: true,
      Binds: ["/var/run/docker.sock:/var/run/docker.sock", `${self.workdir}:${self.workdir}`],
    },
    Labels: { "homelab.role": "self-updater" },
  });
  await helper.start();
}

export function readSelfLog(workdir) {
  const text = readFileSafe(path.join(workdir, ".self-update.log"));
  return text.split("\n").slice(-40).join("\n");
}

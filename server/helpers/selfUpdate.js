import fs from "fs";
import path from "path";
import { docker } from "./dockerUtils.js";
import { SELF_STACK, STACKS_DIR } from "../config/constants.js";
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

export function buildScript({ mode, project, file, service, logFile }) {
  const base = `docker compose -p ${q(project)} -f ${q(file)}`;
  const first = mode === "build" ? `${base} build --no-cache ${q(service)}` : `${base} pull ${q(service)}`;
  return [
    "sleep 3",
    `exec >> ${q(logFile)} 2>&1`,
    `echo "== $(date -u +%FT%TZ) self-update start (${mode})"`,
    `if ${first} && ${base} up -d --force-recreate ${q(service)}; then echo "== done"; else echo "== FAILED, the running version was left alone"; fi`,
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

export async function selfStatus(fetchImpl = fetch) {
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
      const branch = repo.branch || "HEAD";
      const res = await fetchImpl(`https://api.github.com/repos/${repo.owner}/${repo.repo}/commits/${encodeURIComponent(branch)}`, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "homelab-os" },
      });
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
      const j = await res.json();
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

export function readSelfLog(workdir) {
  const text = readFileSafe(path.join(workdir, ".self-update.log"));
  return text.split("\n").slice(-40).join("\n");
}

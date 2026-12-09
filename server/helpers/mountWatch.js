import fs from "fs";
import path from "path";
import { HOSTFS } from "../config/constants.js";
import { docker } from "./dockerUtils.js";
import { sendAlert } from "./notify.js";
import { readHomepage } from "./homepage.js";
import { getFeatures } from "./storage.js";

// Which drives should be mounted (from the host's fstab) and which of them are.
// A container with a folder on a drive that is not mounted writes to the system
// disk instead, and nothing complains. That is what this looks for.

export function parseFstab(text) {
  const out = [];
  for (const raw of String(text).split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [, mp, type, opts = ""] = line.split(/\s+/);
    if (!mp || !mp.startsWith("/") || mp === "/") continue;
    if (type === "swap" || type === "none") continue;
    const o = opts.split(",");
    if (o.includes("noauto") || o.includes("bind") || o.includes("x-systemd.automount")) continue;
    out.push(mp.replace(/\\040/g, " ").replace(/\/+$/, ""));
  }
  return [...new Set(out)];
}

const under = (p, mp) => p === mp || p.startsWith(mp + "/");

// Pure: decides what is wrong from plain data.
// mountpoints: from fstab. mounted: Set of those that are mounted now.
// binds: [{ container, source, dest }] for running containers.
export function evaluate({ mountpoints, mounted, binds }) {
  const drives = mountpoints.map((mp) => ({ mountpoint: mp, mounted: mounted.has(mp) }));
  const problems = [];
  for (const d of drives) if (!d.mounted) problems.push(`${d.mountpoint} is not mounted.`);

  const owner = (src) => mountpoints.filter((mp) => under(src, mp)).sort((a, b) => b.length - a.length)[0] || null;
  const writers = [];
  for (const b of binds) {
    const mp = owner(b.source);
    if (mp && !mounted.has(mp)) writers.push({ container: b.container, source: b.source, mountpoint: mp });
  }
  const seen = new Set();
  for (const w of writers) {
    const key = `${w.container}|${w.mountpoint}`;
    if (seen.has(key)) continue;
    seen.add(key);
    problems.push(/frigate/i.test(w.container)
      ? `Frigate is recording to the system disk instead of ${w.mountpoint}, because the drive is not mounted.`
      : `${w.container} uses ${w.source}, but ${w.mountpoint} is not mounted, so it is writing to the system disk.`);
  }

  const fb = binds.filter((b) => /frigate/i.test(b.container) && /^\/media\/frigate\/?$/.test(b.dest))[0];
  let frigate = null;
  if (fb) {
    const mp = owner(fb.source);
    frigate = { source: fb.source, drive: mp, onDrive: Boolean(mp && mounted.has(mp)), onSystemDisk: !mp || !mounted.has(mp) };
  }
  return { drives, problems, writers, frigate };
}

// True when the app sees mounts and unmounts on the host as they happen (mount propagation).
export function hostfsLive(mountinfo, root = HOSTFS) {
  for (const line of String(mountinfo).split("\n")) {
    const f = line.split(" ");
    if (f[4] === root) return f.slice(6, f.indexOf("-")).some((x) => x.startsWith("master:") || x.startsWith("shared:"));
  }
  return false;
}

const devOf = (p) => { try { return fs.statSync(p).dev; } catch { return null; } };

export async function checkMounts(root = HOSTFS) {
  let fstab = "";
  try { fstab = fs.readFileSync(path.join(root, "etc/fstab"), "utf-8"); } catch { throw new Error("Cannot read the server's fstab. Is the server drive shared with the app?"); }
  const mountpoints = parseFstab(fstab);
  const rootDev = devOf(root);
  const mounted = new Set(mountpoints.filter((mp) => {
    const d = devOf(path.join(root, mp));
    return d !== null && d !== rootDev;
  }));
  const list = await docker.listContainers({ all: false });
  const binds = list.flatMap((c) => (c.Mounts || [])
    .filter((m) => m.Type === "bind" && m.Source)
    .map((m) => ({ container: String(c.Names?.[0] || c.Id).replace(/^\//, ""), source: m.Source, dest: m.Destination })));
  let live = false;
  try { live = hostfsLive(fs.readFileSync("/proc/self/mountinfo", "utf-8"), root); } catch { /* unknown */ }
  return { checkedAt: Date.now(), live, ...evaluate({ mountpoints, mounted, binds }) };
}

// Background check. Tells you when the set of problems changes, once per change.
let last = null;
export async function mountWatchTick() {
  if (!getFeatures().mountwatch) { last = null; return; }
  let r;
  try { r = await checkMounts(); } catch { return; }
  const key = r.problems.join("\n");
  if (last === null && !key) { last = key; return; }
  if (key === last) return;
  const was = last;
  last = key;
  const alerts = readHomepage().alerts;
  if (key) await sendAlert("Storage problem", r.problems.join("\n"), alerts);
  else if (was) await sendAlert("Storage is back to normal", "All drives are mounted again.", alerts);
}

export function startMountWatch(everyMs = 5 * 60 * 1000) {
  const t = setInterval(() => { mountWatchTick().catch(() => {}); }, everyMs);
  t.unref?.();
  setTimeout(() => { mountWatchTick().catch(() => {}); }, 20000).unref?.();
}

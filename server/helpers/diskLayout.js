import fs from "fs";
import path from "path";
import { getDiskHealth } from "./smart.js";

// A read-only picture of the machine's drives, built without any extra tools:
// /sys lists the block devices and /proc/self/mountinfo says which of them are
// mounted into this container (a bind-mounted folder still reports the
// partition it lives on). Nothing here can change a disk.

const OCTAL = /\\([0-7]{3})/g;
const unescapeMount = (s) => s.replace(OCTAL, (_, o) => String.fromCharCode(parseInt(o, 8)));

export function parseMountinfo(text) {
  const out = [];
  for (const line of String(text).split("\n")) {
    const dash = line.indexOf(" - ");
    if (dash < 0) continue;
    const left = line.slice(0, dash).split(" ");
    const right = line.slice(dash + 3).split(" ");
    if (left.length < 6 || right.length < 2) continue;
    out.push({
      majmin: left[2],
      root: unescapeMount(left[3]),
      mountpoint: unescapeMount(left[4]),
      fsType: right[0],
      source: unescapeMount(right[1]),
    });
  }
  return out;
}

const SKIP = /^(loop|ram|zram|nbd|sr|fd|dm-)/;

function read(f) {
  try { return fs.readFileSync(f, "utf-8").trim(); } catch { return null; }
}

export function listBlockDevices(sys = "/sys/class/block") {
  let names = [];
  try { names = fs.readdirSync(sys); } catch { return []; }
  const disks = new Map();
  const parts = [];
  for (const name of names) {
    if (SKIP.test(name)) continue;
    const dir = path.join(sys, name);
    const sectors = Number(read(path.join(dir, "size")));
    const entry = { name, majmin: read(path.join(dir, "dev")), sizeBytes: Number.isFinite(sectors) ? sectors * 512 : 0 };
    if (fs.existsSync(path.join(dir, "partition"))) {
      let parent = null;
      try { parent = path.basename(path.dirname(fs.realpathSync(dir))); } catch { /* ignore */ }
      parts.push({ ...entry, parent });
    } else {
      const rotational = read(path.join(dir, "queue/rotational"));
      disks.set(name, {
        ...entry,
        model: (read(path.join(dir, "device/model")) || "").replace(/\s+/g, " "),
        removable: read(path.join(dir, "removable")) === "1",
        kind: name.startsWith("nvme") ? "NVMe" : name.startsWith("md") ? "RAID" : rotational === "0" ? "SSD" : rotational === "1" ? "HDD" : "Disk",
        partitions: [],
      });
    }
  }
  for (const p of parts) disks.get(p.parent)?.partitions.push(p);
  for (const d of disks.values()) d.partitions.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return [...disks.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export function usageOf(p) {
  try {
    const st = fs.statfsSync(p);
    const total = st.blocks * st.bsize;
    const used = (st.blocks - st.bfree) * st.bsize;
    const base = used + st.bavail * st.bsize;
    return { totalBytes: total, usedBytes: used, freeBytes: st.bavail * st.bsize, percent: base > 0 ? Math.round((used / base) * 100) : 0 };
  } catch {
    return null;
  }
}

// mergerfs shows its branch list as the mount source, e.g. "/mnt/d1=RW:/mnt/d2=NC".
export function parseBranches(source) {
  return String(source)
    .split(":")
    .map((b) => b.replace(/=(RW|RO|NC)$/i, "").trim())
    .filter((b) => b.startsWith("/"));
}

// /proc/swaps is not namespaced, so it lists the host's swap partitions even in a container.
export function parseSwaps(text) {
  const out = new Map();
  for (const line of String(text).split("\n").slice(1)) {
    const [file, , size, used] = line.trim().split(/\s+/);
    if (!file?.startsWith("/dev/") || !(Number(size) > 0)) continue;
    const total = Number(size) * 1024;
    const usedBytes = Number(used) * 1024;
    out.set(path.basename(file), { totalBytes: total, usedBytes, freeBytes: total - usedBytes, percent: Math.round((usedBytes / total) * 100) });
  }
  return out;
}

// An extended-partition container (a 1 KB stub that only holds logical partitions) is not a place data lives.
const isContainerStub = (b) => b.sizeBytes <= 4 * 1024 * 1024;

export function buildLayout({ blocks, mounts, usage = usageOf, swaps = new Map() }) {
  // Several bind mounts can point at the same partition; keep them all, shortest path first.
  const byDev = new Map();
  for (const m of mounts) {
    if (!m.source.startsWith("/dev/")) continue;
    if (!byDev.has(m.majmin)) byDev.set(m.majmin, []);
    byDev.get(m.majmin).push(m);
  }
  const describe = (b) => {
    const list = (byDev.get(b.majmin) || []).slice().sort((a, c) => a.mountpoint.length - c.mountpoint.length);
    const first = list[0];
    const swap = swaps.get(b.name);
    if (swap && !first) return { name: b.name, sizeBytes: b.sizeBytes, fsType: "swap", mounts: [], usage: swap };
    return {
      name: b.name,
      sizeBytes: b.sizeBytes,
      fsType: first?.fsType || null,
      mounts: list.map((m) => m.mountpoint),
      usage: first ? usage(first.mountpoint) : null,
    };
  };

  const pools = mounts
    .filter((m) => m.fsType === "fuse.mergerfs")
    .map((m) => ({
      path: m.mountpoint,
      usage: usage(m.mountpoint),
      branches: parseBranches(m.source).map((p) => ({ path: p, usage: usage(p) })),
    }));
  const poolOf = (mountpoints) => pools
    .filter((pl) => pl.branches.some((b) => mountpoints.some((mp) => mp === b.path || mp.startsWith(b.path + "/") || b.path.startsWith(mp + "/"))))
    .map((pl) => pl.path);

  const drives = blocks.map((d) => {
    const real = d.partitions.filter((p) => !isContainerStub(p) || (byDev.get(p.majmin) || []).length);
    const parts = d.partitions.length ? real.map(describe) : [describe(d)]; // whole-disk filesystem
    for (const p of parts) p.pools = poolOf(p.mounts);
    return { name: d.name, model: d.model, kind: d.kind, sizeBytes: d.sizeBytes, removable: d.removable, partitions: parts };
  });
  return { drives, pools };
}

const smartFor = (name, smart) => smart.disks?.find((s) => {
  const base = path.basename(s.device || "");
  return base && (base === name || new RegExp(`^${base}n\\d+$`).test(name));
});

export async function getStorageOverview({ force = false } = {}) {
  const mounts = parseMountinfo(read("/proc/self/mountinfo") || "");
  const layout = buildLayout({ blocks: listBlockDevices(), mounts, swaps: parseSwaps(read("/proc/swaps") || "") });
  const smart = await getDiskHealth(force);
  for (const d of layout.drives) d.smart = smartFor(d.name, smart) || null;
  return { ...layout, smartAvailable: smart.available, smartReason: smart.available ? null : smart.reason };
}

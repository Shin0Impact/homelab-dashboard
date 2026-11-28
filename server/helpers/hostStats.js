import fs from "fs";
import os from "os";
import path from "path";
import { formatSize } from "./sysInfo.js";

// Real "used" memory = total - MemAvailable (page cache counts as available),
// which is what `free` and htop report. os.freemem() ignores the cache and
// made the dashboard show the box as nearly full.
export function getMemory() {
  try {
    const kv = {};
    for (const line of fs.readFileSync("/proc/meminfo", "utf-8").split("\n")) {
      const m = line.match(/^(\w+):\s+(\d+)\s*kB/);
      if (m) kv[m[1]] = Number(m[2]) * 1024;
    }
    if (kv.MemTotal && kv.MemAvailable !== undefined) {
      return {
        total: kv.MemTotal,
        available: kv.MemAvailable,
        used: kv.MemTotal - kv.MemAvailable,
        swapTotal: kv.SwapTotal || 0,
        swapUsed: (kv.SwapTotal || 0) - (kv.SwapFree || 0),
      };
    }
  } catch {
    /* not Linux */
  }
  const total = os.totalmem();
  const available = os.freemem();
  return { total, available, used: total - available, swapTotal: 0, swapUsed: 0 };
}

// DISK_PATHS="/opt/stacks=System,/mnt/4TB1=4TB Drive" (label optional).
// Uses statfs on explicit paths instead of mounting the whole host root.
export function getDiskPaths() {
  const raw = process.env.DISK_PATHS || "/opt/stacks=System,/mnt/4TB1=4TB Drive";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((entry) => {
      const [p, ...label] = entry.split("=");
      return { path: p.trim(), label: label.join("=").trim() || p.trim() };
    });
}

export function getDisks() {
  const drives = [];
  const seenDev = new Set();
  for (const { path: p, label } of getDiskPaths()) {
    try {
      const st = fs.statfsSync(p);
      const dev = fs.statSync(p).dev;
      if (seenDev.has(dev)) continue; // same filesystem listed twice
      seenDev.add(dev);
      const totalBytes = st.blocks * st.bsize;
      const usedBytes = (st.blocks - st.bfree) * st.bsize;
      // Percent like `df`: used / (used + available-to-users)
      const pctBase = usedBytes + st.bavail * st.bsize;
      const totalGB = totalBytes / 1024 ** 3;
      const usedGB = usedBytes / 1024 ** 3;
      drives.push({
        mount: label,
        path: p,
        filesystem: p,
        fsType: "",
        usedGB,
        totalGB,
        usedFormatted: formatSize(usedGB),
        totalFormatted: formatSize(totalGB),
        percentage: pctBase > 0 ? Math.round((usedBytes / pctBase) * 100) : 0,
      });
    } catch {
      /* path not mounted in this container */
    }
  }
  const totalUsed = drives.reduce((a, d) => a + d.usedGB, 0);
  const totalCap = drives.reduce((a, d) => a + d.totalGB, 0);
  return {
    usedFormatted: formatSize(totalUsed),
    totalFormatted: formatSize(totalCap),
    percentage: totalCap > 0 ? Math.round((totalUsed / totalCap) * 100) : 0,
    driveCount: drives.length,
    drives,
  };
}

export function getTemperatures() {
  const out = [];
  const read = (f) => {
    try {
      return fs.readFileSync(f, "utf-8").trim();
    } catch {
      return null;
    }
  };
  try {
    const hw = "/sys/class/hwmon";
    for (const d of fs.readdirSync(hw)) {
      const name = read(path.join(hw, d, "name")) || d;
      for (const f of fs.readdirSync(path.join(hw, d))) {
        const m = f.match(/^temp(\d+)_input$/);
        if (!m) continue;
        const v = Number(read(path.join(hw, d, f)));
        if (!Number.isFinite(v) || v <= 0) continue;
        const label = read(path.join(hw, d, `temp${m[1]}_label`)) || `temp${m[1]}`;
        out.push({ sensor: `${name} ${label}`, celsius: Math.round(v / 100) / 10 });
      }
    }
  } catch {
    /* no sensors exposed */
  }
  if (out.length === 0) {
    try {
      for (const z of fs.readdirSync("/sys/class/thermal")) {
        if (!z.startsWith("thermal_zone")) continue;
        const v = Number(read(`/sys/class/thermal/${z}/temp`));
        if (Number.isFinite(v) && v > 0) {
          out.push({ sensor: read(`/sys/class/thermal/${z}/type`) || z, celsius: Math.round(v / 100) / 10 });
        }
      }
    } catch {
      /* none */
    }
  }
  return out;
}

export function getHostInfo() {
  return {
    hostname: os.hostname(),
    uptimeSec: Math.round(os.uptime()),
    load: os.loadavg().map((n) => Math.round(n * 100) / 100),
    cpus: os.cpus().length,
    cpuModel: os.cpus()[0]?.model || "",
    kernel: os.release(),
    temps: getTemperatures(),
    memory: getMemory(),
  };
}

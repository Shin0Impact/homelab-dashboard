import fs from "fs";
import path from "path";
import { USERS_FILE } from "../config/constants.js";
import { execFileAsync } from "./sysInfo.js";
import { sendAlert } from "./notify.js";
import { readHomepage } from "./homepage.js";

// SMART data via smartctl. It only works when the container can see the disks
// (see deploy/compose.yaml), so every failure becomes "unavailable" with a
// reason instead of an error.
let cache = { t: 0, data: null };
const TTL = 5 * 60 * 1000;

async function smartctl(args) {
  try {
    const { stdout } = await execFileAsync("smartctl", args, { timeout: 15000, maxBuffer: 4 * 1024 * 1024 });
    return JSON.parse(stdout);
  } catch (err) {
    // smartctl uses non-zero exit codes as a bit mask for warnings; the JSON is still on stdout.
    if (err.stdout) {
      try { return JSON.parse(err.stdout); } catch { /* fall through */ }
    }
    if (err.code === "ENOENT") throw Object.assign(new Error("smartctl is not installed in this image"), { soft: true });
    throw err;
  }
}

const attr = (d, id) => d.ata_smart_attributes?.table?.find((a) => a.id === id);

export function summarise(d) {
  const nvme = d.nvme_smart_health_information_log;
  const reallocated = attr(d, 5)?.raw?.value;
  const pending = attr(d, 197)?.raw?.value;
  const uncorrectable = attr(d, 198)?.raw?.value;
  const passed = d.smart_status?.passed;
  const warnings = [];
  if (passed === false) warnings.push("SMART reports the drive is failing");
  if (reallocated > 0) warnings.push(`${reallocated} reallocated sectors`);
  if (pending > 0) warnings.push(`${pending} sectors waiting to be reallocated`);
  if (uncorrectable > 0) warnings.push(`${uncorrectable} sectors could not be read back`);
  if (nvme?.percentage_used >= 90) warnings.push(`${nvme.percentage_used}% of rated life used`);
  if (nvme?.critical_warning) warnings.push("NVMe critical warning is set");
  const temp = d.temperature?.current ?? null;
  if (temp !== null && temp >= 60) warnings.push(`running hot (${temp}°C)`);
  return {
    device: d.device?.name,
    model: d.model_name || d.device?.name,
    serialTail: d.serial_number ? String(d.serial_number).slice(-4) : null,
    passed: passed ?? null,
    tempC: temp,
    powerOnHours: d.power_on_time?.hours ?? null,
    lifeUsedPct: nvme?.percentage_used ?? null,
    reallocated: reallocated ?? null,
    pending: pending ?? null,
    uncorrectable: uncorrectable ?? null,
    status: passed === false || nvme?.critical_warning ? "failing" : warnings.length ? "warning" : passed ? "healthy" : "unknown",
    warnings,
  };
}

export async function getDiskHealth(force = false) {
  if (!force && cache.data && Date.now() - cache.t < TTL) return cache.data;
  let data;
  try {
    const scan = await smartctl(["--scan", "-j"]);
    const devices = (scan.devices || []).map((x) => x.name);
    if (!devices.length) {
      data = { available: false, reason: "No disks are visible to the container. Add them under devices: in the compose file.", disks: [] };
    } else {
      const disks = [];
      for (const dev of devices) {
        try {
          disks.push(summarise(await smartctl(["-a", "-j", dev])));
        } catch (err) {
          disks.push({ device: dev, status: "unknown", warnings: [String(err.message).slice(0, 120)] });
        }
      }
      data = { available: true, disks };
    }
  } catch (err) {
    data = { available: false, reason: err.soft ? err.message : "smartctl could not run: " + String(err.message).slice(0, 120), disks: [] };
  }
  cache = { t: Date.now(), data };
  return data;
}

// ---- weekly check -----------------------------------------------------------
const BASELINE = path.join(path.dirname(USERS_FILE), "disk-baseline.json");
const COUNTERS = [["reallocated", "reallocated sectors"], ["pending", "sectors waiting to be reallocated"], ["uncorrectable", "sectors that could not be read"]];
const readBaseline = () => { try { return JSON.parse(fs.readFileSync(BASELINE, "utf-8")); } catch { return null; } };
const diskKey = (d) => `${d.device}:${d.serialTail || ""}`;

// Compares the bad-sector counters with the last check. Pure, so it can be tested.
// Returns the lines worth telling the owner about.
export function diffDisks(prev, disks) {
  const lines = [];
  for (const d of disks) {
    if (d.status === "failing") lines.push(`${d.model} (${d.device}): SMART says the drive is failing`);
    const before = prev?.[diskKey(d)];
    for (const [key, label] of COUNTERS) {
      const now = d[key];
      if (typeof now !== "number") continue;
      if (before && typeof before[key] === "number") {
        if (now > before[key]) lines.push(`${d.model} (${d.device}): ${label} went from ${before[key]} to ${now}`);
      } else if (!prev && now > 0) {
        lines.push(`${d.model} (${d.device}): ${now} ${label}`);
      }
    }
  }
  return lines;
}

// Runs the check, tells the owner if something got worse, and remembers the numbers.
export async function checkDisks() {
  const health = await getDiskHealth(true);
  if (!health.available) throw new Error(health.reason);
  const prev = readBaseline();
  const lines = diffDisks(prev, health.disks);
  const next = Object.fromEntries(health.disks.map((d) => [diskKey(d), { reallocated: d.reallocated, pending: d.pending, uncorrectable: d.uncorrectable }]));
  if (lines.length) {
    const sent = await sendAlert("Disk health", lines.join("\n"), readHomepage().alerts);
    if (!sent.length) throw new Error(`${lines.length} warning(s) but no alert channel is set up: ${lines[0]}`);
    if (!sent.some((r) => r.ok)) throw new Error(`Could not send the alert (${sent.map((r) => `${r.channel}: ${r.error}`).join(", ")}): ${lines[0]}`);
  }
  // Saved only after the alert went out, so a failed send is tried again next time.
  fs.writeFileSync(BASELINE, JSON.stringify(next), { mode: 0o600 });
  return lines.length ? `${lines.length} warning(s): ${lines[0]}` : `${health.disks.length} disk(s) checked, no change`;
}

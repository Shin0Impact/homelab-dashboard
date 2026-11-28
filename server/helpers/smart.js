import { execFileAsync } from "./sysInfo.js";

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
  const passed = d.smart_status?.passed;
  const warnings = [];
  if (passed === false) warnings.push("SMART reports the drive is failing");
  if (reallocated > 0) warnings.push(`${reallocated} reallocated sectors`);
  if (pending > 0) warnings.push(`${pending} sectors waiting to be reallocated`);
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

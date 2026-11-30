import express from "express";
import si from "systeminformation";
import { docker } from "../helpers/dockerUtils.js";
import { execAsync } from "../helpers/sysInfo.js";
import { getMemory, getDisks, getHostInfo } from "../helpers/hostStats.js";
import { getServicesTelemetry } from "../helpers/appActivity.js";
import { authenticateToken } from "./auth.js";
import { getContainerStats } from "../helpers/containerStats.js";
import { getTailscaleDevices } from "../helpers/tailscale.js";
import { sumPhysical } from "../helpers/netRates.js";

const router = express.Router();

// Telemetry shows container names, usage and network layout, so it needs login.
router.get("/services-telemetry", authenticateToken, async (req, res) => {
  try {
    const servicesStats = await getServicesTelemetry();
    res.json(servicesStats);
  } catch (err) {
    res.json({});
  }
});

router.get("/tailscale", authenticateToken, async (req, res) => {
  try {
    const { stdout } = await execAsync("tailscale status --json");
    const status = JSON.parse(stdout);

    const isConnected = status.BackendState === "Running";
    const activePeers = status.Peer
      ? Object.values(status.Peer).filter((p) => p.Online).length
      : 0;

    res.json({
      connected: isConnected,
      devicesCount: isConnected ? activePeers + 1 : 0,
      tailnet: status.CurrentTailnet?.Name || "tailnet",
    });
  } catch (err) {
    res.json({ connected: false, devicesCount: 0, tailnet: "disconnected" });
  }
});

router.get("/tailscale/devices", authenticateToken, async (req, res) => {
  res.json(await getTailscaleDevices());
});

router.get("/containers-stats", authenticateToken, async (req, res) => {
  try {
    res.json(await getContainerStats());
  } catch {
    res.json([]);
  }
});

router.get("/storage", authenticateToken, (req, res) => {
  res.json(getDisks());
});

router.get("/host", authenticateToken, (req, res) => {
  res.json(getHostInfo());
});

// Network throughput from `systeminformation`. networkStats() reports bytes per
// second since its previous call, so the first couple of polls read low.
async function getNetworkThroughputKBs() {
  try {
    // "*" = every card. Without it only the default one is read, which misses
    // traffic when the default route is not the card the streams leave from.
    const { rx, tx, ifaces } = sumPhysical(await si.networkStats("*"));
    return {
      down: Math.round((rx / 1024) * 10) / 10,
      up: Math.round((tx / 1024) * 10) / 10,
      ifaces,
    };
  } catch (err) {
    console.error("Network stats error:", err.message);
    return { down: 0, up: 0, ifaces: [] };
  }
}

// CPU load from `systeminformation`, which already handles the tick-counter
// quirks of ARM boards and virtualized hosts.
async function getCpuPercent() {
  try {
    const load = await si.currentLoad();
    return Math.round(load.currentLoad);
  } catch (err) {
    console.error("CPU load error:", err.message);
    return 0;
  }
}

// CPU and network rates are "change since the last reading". Several open tabs
// or devices each reading every second would chop that into tiny, noisy
// windows, so everyone shares one reading per second.
let sampled = { t: 0, value: null, pending: null };
async function sampleLoad() {
  if (sampled.value && Date.now() - sampled.t < 900) return sampled.value;
  if (!sampled.pending) {
    sampled.pending = Promise.all([getCpuPercent(), getNetworkThroughputKBs()])
      .then(([cpuLoad, net]) => { sampled = { t: Date.now(), value: { cpuLoad, net }, pending: null }; return sampled.value; })
      .catch((e) => { sampled.pending = null; throw e; });
  }
  return sampled.pending;
}

router.get("/telemetry", authenticateToken, async (req, res) => {
  res.setHeader("Content-Type", "application/json");

  try {
    const mem = getMemory();
    const totalMemGB = parseFloat((mem.total / 1024 ** 3).toFixed(1));
    const freeMemGB = parseFloat((mem.available / 1024 ** 3).toFixed(1));
    const usedMemGB = parseFloat((mem.used / 1024 ** 3).toFixed(1));

    const ramBreakdown = [
      { name: "Used RAM", value: usedMemGB, fill: "#a855f7" },
      { name: "Available RAM", value: freeMemGB, fill: "#22c55e" },
    ];

    const { cpuLoad, net } = await sampleLoad();

    res.json({
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      cpuLoad,
      ram: ramBreakdown,
      net,
      totalMemGB,
      usedMemGB,
      freeMemGB,
    });
  } catch (err) {
    res
      .status(500)
      .json({ error: "Failed to collect telemetry", details: err.message });
  }
});

// Per-container CPU and memory for the Metrics process table. Kept apart from
// /telemetry because it calls Docker stats once per running container, and
// /telemetry is polled every second. Only the Metrics page fetches this, and
// less often.
router.get("/telemetry/processes", authenticateToken, async (req, res) => {
  try {
    // Same measurements as everywhere else (cached for a few seconds): memory
    // leaves out the file cache the kernel lends to a container, and CPU is the
    // share of the whole server, so the rows add up to the Processor figure.
    const stats = await getContainerStats();
    const processes = stats.map((c) => ({
      id: c.id,
      name: c.name,
      pid: c.id.substring(0, 8),
      cpu: c.cpuOfHost,
      mem: `${Math.round(c.memBytes / (1024 * 1024))} MB`,
      memValue: Math.round(c.memBytes / (1024 * 1024)),
      status: "running",
    }));
    processes.sort((a, b) => b.cpu - a.cpu || b.memValue - a.memValue);
    res.json({ processes });
  } catch (err) {
    res.status(500).json({ error: "Failed to collect process telemetry", details: err.message });
  }
});

export default router;

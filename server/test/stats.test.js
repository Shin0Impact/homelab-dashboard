import { test } from "node:test";
import assert from "node:assert/strict";
import { computeStats } from "../helpers/containerStats.js";
import { parseTailscale } from "../helpers/tailscale.js";

test("CPU is a percentage of one core; page cache is not counted as memory", () => {
  const raw = {
    cpu_stats: { cpu_usage: { total_usage: 2_000_000 }, system_cpu_usage: 20_000_000, online_cpus: 4 },
    precpu_stats: { cpu_usage: { total_usage: 1_000_000 }, system_cpu_usage: 10_000_000 },
    memory_stats: { usage: 500_000_000, limit: 8e9, stats: { inactive_file: 200_000_000 } },
    networks: { eth0: { rx_bytes: 3000, tx_bytes: 1000 } },
  };
  const s = computeStats(raw, { t: 0, rx: 1000, tx: 1000 }, 2000);
  assert.equal(s.cpu, 40); // 10% of 4 cores' time = 40% of one core
  assert.equal(s.cpuOfHost, 10); // the same load as a share of the whole machine, for the Metrics table
  assert.equal(s.memBytes, 300_000_000);
  assert.equal(s.rxRate, 1000);
  assert.equal(s.txRate, 0);
});

test("first sample has no rate, and host-network containers work", () => {
  const s = computeStats({ cpu_stats: {}, precpu_stats: {}, memory_stats: { usage: 10 } }, undefined);
  assert.equal(s.cpu, 0);
  assert.equal(s.rxRate, 0);
});

test("tailscale status becomes a device list", () => {
  const t = parseTailscale({
    BackendState: "Running", CurrentTailnet: { Name: "me.ts.net" }, MagicDNSSuffix: "tail1.ts.net",
    Self: { HostName: "server", TailscaleIPs: ["100.1.1.1", "fd7a::1"], OS: "linux" },
    Peer: {
      a: { HostName: "phone", TailscaleIPs: ["100.1.1.2"], OS: "android", Online: true },
      b: { HostName: "old-laptop", TailscaleIPs: ["100.1.1.3"], OS: "windows", Online: false, LastSeen: "2026-01-01T00:00:00Z" },
      c: { HostName: "exit", TailscaleIPs: ["100.1.1.4"], Online: true, ExitNodeOption: true, ExitNode: true },
    },
  });
  assert.equal(t.devices[0].name, "server");
  assert.equal(t.devices[0].ip, "100.1.1.1");
  assert.equal(t.devices.find((d) => d.name === "old-laptop").stale, true);
  assert.equal(t.devices.find((d) => d.name === "exit").usingAsExitNode, true);
  assert.equal(t.devices.at(-1).name, "old-laptop", "offline devices sort last");
});

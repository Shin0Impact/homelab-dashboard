import { docker } from "./dockerUtils.js";

// Per-container CPU, memory and network, like `docker stats` but for the web.
export function computeStats(raw, prev, now = Date.now()) {
  const cpuDelta = (raw.cpu_stats?.cpu_usage?.total_usage || 0) - (raw.precpu_stats?.cpu_usage?.total_usage || 0);
  const sysDelta = (raw.cpu_stats?.system_cpu_usage || 0) - (raw.precpu_stats?.system_cpu_usage || 0);
  const cpus = raw.cpu_stats?.online_cpus || raw.cpu_stats?.cpu_usage?.percpu_usage?.length || 1;
  // 100% = one full core, like `top`, so a busy 4-core container can read 400%.
  const share = sysDelta > 0 && cpuDelta > 0 ? (cpuDelta / sysDelta) * 100 : 0; // of the whole machine
  const cpu = share * cpus;

  const m = raw.memory_stats || {};
  const cache = m.stats?.inactive_file ?? m.stats?.total_inactive_file ?? m.stats?.cache ?? 0; // page cache isn't "used" memory
  const memBytes = Math.max(0, (m.usage || 0) - cache);

  let rx = 0, tx = 0;
  for (const n of Object.values(raw.networks || {})) { rx += n.rx_bytes || 0; tx += n.tx_bytes || 0; }
  let rxRate = 0, txRate = 0;
  if (prev && now > prev.t && rx >= prev.rx && tx >= prev.tx) {
    const s = (now - prev.t) / 1000;
    rxRate = (rx - prev.rx) / s;
    txRate = (tx - prev.tx) / s;
  }
  return { cpu: Math.round(cpu * 10) / 10, cpuOfHost: Math.round(share * 10) / 10, memBytes, memLimit: m.limit || 0, rxRate, txRate, _totals: { t: now, rx, tx } };
}

const prevNet = new Map();
let cache = { t: 0, data: [] };

export async function getContainerStats() {
  if (Date.now() - cache.t < 4000) return cache.data;
  const running = (await docker.listContainers()).filter((c) => c.State === "running");
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(6, running.length) }, async () => {
    while (i < running.length) {
      const c = running[i++];
      try {
        const raw = await docker.getContainer(c.Id).stats({ stream: false });
        const s = computeStats(raw, prevNet.get(c.Id));
        prevNet.set(c.Id, s._totals);
        delete s._totals;
        out.push({ id: c.Id, name: c.Names[0]?.replace(/^\//, "") || c.Id.slice(0, 12), ...s });
      } catch { /* container stopped while reading */ }
    }
  }));
  for (const id of prevNet.keys()) if (!running.some((c) => c.Id === id)) prevNet.delete(id);
  cache = { t: Date.now(), data: out };
  return out;
}

import net from "net";
import { docker } from "./dockerUtils.js";
import { readHomepage, readUptime, writeUptime } from "./homepage.js";
import { sendAlert } from "./notify.js";

const HISTORY = 90;
let state = readUptime(); // { [monitorId]: { last, history:[{t,up,ms}] } }
const running = new Set();

async function check(m) {
  const started = Date.now();
  try {
    if (m.kind === "http") {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      try {
        const res = await fetch(m.target, { signal: ctrl.signal, redirect: "manual" });
        return { up: res.status < 400, ms: Date.now() - started, info: `HTTP ${res.status}` };
      } finally {
        clearTimeout(timer);
      }
    }
    if (m.kind === "tcp") {
      const [host, port] = [m.target.slice(0, m.target.lastIndexOf(":")), Number(m.target.slice(m.target.lastIndexOf(":") + 1))];
      await new Promise((resolve, reject) => {
        const s = net.connect({ host, port, timeout: 4000 }, () => { s.destroy(); resolve(); });
        s.on("timeout", () => { s.destroy(); reject(new Error("timeout")); });
        s.on("error", reject);
      });
      return { up: true, ms: Date.now() - started, info: "open" };
    }
    if (m.kind === "docker") {
      const list = await docker.listContainers({ all: true });
      const c = list.find((x) => x.Names.some((n) => n.replace(/^\//, "") === m.target));
      return { up: c?.State === "running", ms: 0, info: c ? c.State : "not found" };
    }
  } catch (err) {
    return { up: false, ms: Date.now() - started, info: err.name === "AbortError" ? "timeout" : err.message.slice(0, 80) };
  }
  return { up: false, ms: 0, info: "unknown kind" };
}

async function tick() {
  const { monitors, alerts = {} } = readHomepage();
  const threshold = alerts.failuresBeforeAlert || 2;
  const now = Date.now();
  const ids = new Set(monitors.map((m) => m.id));
  for (const k of Object.keys(state)) if (!ids.has(k)) delete state[k];

  await Promise.all(
    monitors.map(async (m) => {
      const s = (state[m.id] ||= { last: null, history: [] });
      if (running.has(m.id) || (s.last && now - s.last.t < m.intervalSec * 1000)) return;
      running.add(m.id);
      try {
        const r = await check(m);
        s.last = { t: now, ...r };
        // Alert on a confirmed outage (N failures in a row) and on recovery,
        // so a single dropped check doesn't page anyone.
        if (r.up) {
          if (s.alertedDown) {
            const mins = Math.max(1, Math.round((now - s.alertedDown) / 60000));
            sendAlert("Back up", `${m.name} is reachable again after about ${mins} min.`, alerts).catch(() => {});
          }
          s.fails = 0;
          s.alertedDown = null;
        } else {
          s.fails = (s.fails || 0) + 1;
          if (s.fails >= threshold && !s.alertedDown) {
            s.alertedDown = now;
            sendAlert("Down", `${m.name} is not responding (${r.info}).`, alerts).catch(() => {});
          }
        }
        s.history.push({ t: now, up: r.up, ms: r.ms });
        if (s.history.length > HISTORY) s.history.splice(0, s.history.length - HISTORY);
      } finally {
        running.delete(m.id);
      }
    }),
  );
}

let lastSave = 0;
export function startUptimeMonitor() {
  const loop = async () => {
    try {
      await tick();
      if (Date.now() - lastSave > 60_000) {
        writeUptime(state);
        lastSave = Date.now();
      }
    } catch (err) {
      console.error("[uptime]", err.message);
    }
  };
  loop();
  setInterval(loop, 10_000).unref();
}

export function getUptimeSummary() {
  const out = {};
  for (const [id, s] of Object.entries(state)) {
    const h = s.history;
    const upCount = h.filter((x) => x.up).length;
    out[id] = {
      up: s.last?.up ?? null,
      ms: s.last?.ms ?? null,
      info: s.last?.info ?? "",
      checkedAt: s.last?.t ?? null,
      uptimePct: h.length ? Math.round((upCount / h.length) * 1000) / 10 : null,
      history: h.slice(-40).map((x) => (x.up ? 1 : 0)),
    };
  }
  return out;
}

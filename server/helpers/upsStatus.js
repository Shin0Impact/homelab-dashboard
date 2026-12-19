import net from "net";

// UPS status from a NUT server (upsd). Reads only: it sends LIST VAR and nothing else,
// so no login is needed and nothing on the UPS can be changed from here.

const NAME_RE = /^[A-Za-z0-9._-]{1,64}$/;

export function upsTarget(env = process.env) {
  const port = Number(env.UPS_PORT);
  const name = String(env.UPS_NAME || "").trim();
  return {
    host: String(env.UPS_HOST || "").trim() || "127.0.0.1",
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : 3493,
    name: NAME_RE.test(name) ? name : "ups",
  };
}

const VAR_RE = /^VAR \S+ (\S+) "((?:[^"\\]|\\.)*)"$/;

// Turns the text of a LIST VAR answer into { "battery.charge": "100", ... }.
export function parseVars(text) {
  const vars = {};
  for (const line of String(text).split("\n")) {
    const m = VAR_RE.exec(line.trim());
    if (m) vars[m[1]] = m[2].replace(/\\(.)/g, "$1");
  }
  return vars;
}

const ERRORS = {
  "UNKNOWN-UPS": (t) => `NUT is running but has no UPS named "${t.name}".`,
  "ACCESS-DENIED": () => "NUT refused the request. Reading needs to be allowed from localhost.",
  "DATA-STALE": () => "NUT has lost contact with the UPS. Check the USB cable.",
  "DRIVER-NOT-CONNECTED": () => "NUT has lost contact with the UPS. Check the USB cable.",
};

// Resolves with { vars } or { error }. Never rejects.
export function readUps(target = upsTarget(), timeoutMs = 3000) {
  return new Promise((resolve) => {
    let buf = "";
    let done = false;
    const socket = net.createConnection({ host: target.host, port: target.port });
    const finish = (result) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs, () => finish({ error: `No answer from NUT at ${target.host}:${target.port}.` }));
    socket.on("connect", () => socket.write(`LIST VAR ${target.name}\n`));
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf-8");
      const err = /^ERR (\S+)/m.exec(buf);
      if (err) return finish({ error: (ERRORS[err[1]] || (() => `NUT answered with ${err[1]}.`))(target) });
      if (/^END LIST VAR/m.test(buf)) finish({ vars: parseVars(buf) });
      else if (buf.length > 256 * 1024) finish({ error: "NUT sent an unexpected answer." });
    });
    socket.on("error", (e) => {
      const why = e.code === "ECONNREFUSED" ? "Nothing is listening" : e.code === "ENOTFOUND" ? "Could not find the host" : "Could not connect";
      finish({ error: `${why} at ${target.host}:${target.port}.` });
    });
    socket.on("close", () => finish({ error: "NUT closed the connection without an answer." }));
  });
}

const num = (v) => {
  if (v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const LABELS = { online: "Online", battery: "On battery", low: "Low battery", unknown: "Unknown" };

// ups.status is a list of flags: OL online, OB on battery, LB low battery, RB replace battery.
export function interpret(vars = {}) {
  const flags = String(vars["ups.status"] || "").split(/\s+/).filter(Boolean);
  const has = (f) => flags.includes(f);
  const state = has("LB") ? "low" : has("OB") ? "battery" : has("OL") ? "online" : "unknown";
  return {
    state,
    label: LABELS[state],
    flags,
    replaceBattery: has("RB"),
    charging: has("CHRG"),
    model: [vars["device.mfr"], vars["device.model"]].filter(Boolean).join(" ") || null,
    battery: num(vars["battery.charge"]),
    load: num(vars["ups.load"]),
    inputVoltage: num(vars["input.voltage"]),
    outputVoltage: num(vars["output.voltage"]),
    inputFrequency: num(vars["input.frequency"]),
    batteryVoltage: num(vars["battery.voltage"]),
  };
}

export async function upsStatus(target = upsTarget(), timeoutMs) {
  const r = await readUps(target, timeoutMs);
  if (r.error) return { reachable: false, reason: r.error };
  if (!Object.keys(r.vars).length) return { reachable: false, reason: `NUT has no data for "${target.name}".` };
  return { reachable: true, checkedAt: Date.now(), ...interpret(r.vars) };
}

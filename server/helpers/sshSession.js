import fs from "fs";
import path from "path";
import { Client } from "ssh2";
import { SETTINGS_FILE } from "../config/constants.js";

// SSH from the browser. The dashboard server is the SSH client: it opens the
// connection, and the browser only ever talks to the dashboard over a
// WebSocket. Passwords and keys are used for that one connection and never
// written anywhere. Host keys are remembered on first use, so a later change
// (a different machine answering on the same address) is refused.

const DIR = path.dirname(SETTINGS_FILE);
export const HOSTS_FILE = path.join(DIR, "ssh_hosts.json");
export const KNOWN_FILE = path.join(DIR, "ssh_known_hosts.json");

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf-8")); } catch { return fallback; }
}
function writeJson(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

const HOST_RE = /^[A-Za-z0-9]([A-Za-z0-9.\-:]{0,251}[A-Za-z0-9])?$/;
const USER_RE = /^[A-Za-z0-9._][A-Za-z0-9._-]{0,63}$/;

// Returns { error } or { value } for a saved-host record (never holds a secret).
export function validateTarget(t) {
  const host = String(t?.host ?? "").trim();
  const port = t?.port === undefined || t?.port === "" ? 22 : Number(t.port);
  const username = String(t?.username ?? "").trim();
  if (!HOST_RE.test(host)) return { error: "Enter a host name or IP address." };
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { error: "The port must be between 1 and 65535." };
  if (!USER_RE.test(username)) return { error: "Enter the user name to log in as." };
  return { value: { host, port, username } };
}

export function listHosts(file = HOSTS_FILE) {
  const raw = readJson(file, []);
  return Array.isArray(raw) ? raw : [];
}

export function saveHosts(list, file = HOSTS_FILE) {
  if (!Array.isArray(list) || list.length > 50) return { error: "Too many saved connections." };
  const out = [];
  for (const h of list) {
    const t = validateTarget(h);
    if (t.error) return { error: t.error };
    const name = String(h.name ?? "").trim().slice(0, 40) || `${t.value.username}@${t.value.host}`;
    out.push({ name, ...t.value, authType: ["key", "server"].includes(h.authType) ? h.authType : "password" });
  }
  writeJson(file, out);
  return { value: out };
}

// A key kept on the server instead of typed in: SSH_KEY_FILE (a mounted file, best)
// or SSH_PRIVATE_KEY, plus SSH_KEY_PASSPHRASE if it has one. It never leaves the
// server; the browser only learns that one is set up.
export function serverKey() {
  const file = (process.env.SSH_KEY_FILE || "").trim();
  let key = "";
  try { key = file ? fs.readFileSync(file, "utf-8") : (process.env.SSH_PRIVATE_KEY || "").replace(/\\n/g, "\n"); } catch { key = ""; }
  return key.trim() ? { privateKey: key, passphrase: process.env.SSH_KEY_PASSPHRASE || undefined } : null;
}

export const fingerprint = (hex) => "SHA256:" + Buffer.from(hex, "hex").toString("base64").replace(/=+$/, "");

// "first" saves and accepts; "match" accepts; "changed" refuses.
export function checkHostKey(hostPort, fp, file = KNOWN_FILE) {
  const known = readJson(file, {});
  if (!known[hostPort]) {
    writeJson(file, { ...known, [hostPort]: fp });
    return "first";
  }
  return known[hostPort] === fp ? "match" : "changed";
}

export function forgetHostKey(hostPort, file = KNOWN_FILE) {
  const known = readJson(file, {});
  delete known[hostPort];
  writeJson(file, known);
}

function explain(err, host, port) {
  const m = String(err?.message || err);
  if (err?.level === "client-authentication" || /authentication methods failed/i.test(m)) return "Login refused. Check the user name and the password or key.";
  if (/ECONNREFUSED/.test(m)) return `Nothing is listening on ${host}:${port}. Is SSH running there?`;
  if (/ENOTFOUND|EAI_AGAIN/.test(m)) return `Could not find ${host}.`;
  if (/ETIMEDOUT|Timed out|EHOSTUNREACH|ENETUNREACH/i.test(m)) return `${host}:${port} did not answer.`;
  if (/passphrase|Encrypted private key|Cannot parse privateKey|Unsupported key/i.test(m)) return "The key could not be read. If it has a passphrase, enter it.";
  return m.slice(0, 160);
}

// opts: { host, port, username, password?, privateKey?, passphrase?, cols, rows }
// cb:   { data(str), status(state, message?) }  states: ready | closed | error | changed
export function openSession(opts, cb, { knownFile = KNOWN_FILE } = {}) {
  const t = validateTarget(opts);
  if (t.error) { cb.status("error", t.error); return null; }
  const { host, port, username } = t.value;
  const stored = opts.useServerKey ? serverKey() : null;
  if (opts.useServerKey && !stored) { cb.status("error", "No server key is set up. Set SSH_KEY_FILE in the app's environment."); return null; }
  const privateKey = stored ? stored.privateKey : opts.privateKey;
  const passphrase = stored ? stored.passphrase : opts.passphrase;
  if (!opts.password && !privateKey) { cb.status("error", "Enter a password or paste a private key."); return null; }

  const client = new Client();
  let stream = null;
  let done = false;
  const finish = (state, message) => { if (done) return; done = true; cb.status(state, message); try { client.end(); } catch { /* closed */ } };

  client.on("ready", () => {
    client.shell({ term: "xterm-256color", cols: opts.cols || 80, rows: opts.rows || 24 }, (err, s) => {
      if (err) return finish("error", "The server did not open a shell.");
      stream = s;
      s.on("data", (d) => cb.data(d.toString("utf-8")));
      s.stderr?.on("data", (d) => cb.data(d.toString("utf-8")));
      s.on("close", () => finish("closed"));
      cb.status("ready");
    });
  });
  client.on("error", (err) => finish("error", explain(err, host, port)));
  client.on("close", () => finish("closed"));
  client.on("keyboard-interactive", (_n, _i, _l, prompts, reply) => reply(prompts.map(() => opts.password || "")));

  let verdict = null;
  try {
    client.connect({
      host, port, username,
      password: opts.password || undefined,
      privateKey: privateKey || undefined,
      passphrase: passphrase || undefined,
      tryKeyboard: !!opts.password,
      readyTimeout: 15000,
      keepaliveInterval: 20000,
      hostHash: "sha256",
      hostVerifier: (hex) => {
        verdict = checkHostKey(`${host}:${port}`, fingerprint(hex), knownFile);
        if (verdict === "changed") { finish("changed", `The identity of ${host}:${port} has changed since you last connected. This can mean someone is intercepting the connection, or that the server was reinstalled.`); return false; }
        if (verdict === "first") cb.data(`\x1b[2mFirst connection to ${host}:${port}. Its key ${fingerprint(hex)} is now remembered.\x1b[0m\r\n`);
        return true;
      },
    });
  } catch (err) {
    finish("error", explain(err, host, port));
    return null;
  }

  return {
    write: (d) => stream?.write(d),
    resize: (cols, rows) => { try { stream?.setWindow(rows, cols, 0, 0); } catch { /* not ready */ } },
    close: () => { done = true; try { client.end(); } catch { /* closed */ } },
  };
}

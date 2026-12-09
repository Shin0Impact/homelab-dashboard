import fs from "fs";
import path from "path";
import ssh2 from "ssh2";
const { Client } = ssh2;
import { SETTINGS_FILE } from "../config/constants.js";
import { serverKey, validateTarget, checkHostKey, fingerprint, explain, KNOWN_FILE } from "./sshSession.js";

// Asks the server itself to mount a drive from its fstab. The app signs in over SSH with
// its server key to a dedicated account. On the server that key is limited to one script,
// which only accepts a mount point listed in fstab, so this cannot run anything else.

export const REMOUNT_FILE = path.join(path.dirname(SETTINGS_FILE), "remount.json");
export const MOUNT_RE = /^\/[A-Za-z0-9._/-]{1,200}$/;

export function readConfig(file = REMOUNT_FILE) {
  try { return JSON.parse(fs.readFileSync(file, "utf-8")); } catch { return null; }
}

// Returns { error } or { value } with host, port and username.
export function cleanConfig(input) {
  const t = validateTarget({ host: input?.host, port: input?.port, username: input?.username });
  return t.error ? { error: t.error.replace("the user name to log in as", "the user name set up for remounting") } : t;
}

export function saveConfig(value, file = REMOUNT_FILE) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

// Only a drive that is in fstab and not mounted right now may be remounted.
export function canRemount(drives, mountpoint) {
  const mp = String(mountpoint || "");
  if (!MOUNT_RE.test(mp) || /(^|\/)\.\.(\/|$)/.test(mp)) return false;
  return drives.some((d) => d.mountpoint === mountpoint && !d.mounted);
}

const OUT_MAX = 8000;

export function remountDrive(mountpoint, cfg, { knownFile = KNOWN_FILE, timeoutMs = 60000 } = {}) {
  return new Promise((resolve) => {
    const key = serverKey();
    if (!key) return resolve({ ok: false, output: "", error: "No server key yet. Create one on the SSH page first." });
    const { host, port, username } = cfg;
    const client = new Client();
    let out = "";
    let settled = false;
    const end = (r) => { if (settled) return; settled = true; clearTimeout(timer); try { client.end(); } catch { /* closed */ } resolve({ output: out.trim(), ...r }); };
    const timer = setTimeout(() => end({ ok: false, error: "The server took too long to answer." }), timeoutMs);
    const add = (d) => { if (out.length < OUT_MAX) out += d.toString("utf-8").slice(0, OUT_MAX - out.length); };
    client.on("ready", () => {
      client.exec(mountpoint, (err, stream) => {
        if (err) return end({ ok: false, error: "The server would not run the command." });
        stream.on("data", add);
        stream.stderr.on("data", add);
        stream.on("close", (code) => end({ ok: code === 0, code, error: code === 0 ? undefined : `The mount command failed (exit ${code}).` }));
      });
    });
    client.on("error", (err) => end({ ok: false, error: explain(err, host, port) }));
    try {
      client.connect({
        host, port, username, privateKey: key.privateKey, passphrase: key.passphrase, readyTimeout: 15000, hostHash: "sha256",
        hostVerifier: (hex) => {
          if (checkHostKey(`${host}:${port}`, fingerprint(hex), knownFile) === "changed") {
            end({ ok: false, error: `The identity of ${host}:${port} has changed since you last connected, so nothing was sent.` });
            return false;
          }
          return true;
        },
      });
    } catch (err) { end({ ok: false, error: explain(err, host, port) }); }
  });
}

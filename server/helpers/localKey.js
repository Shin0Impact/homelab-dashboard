import fs from "fs";
import path from "path";
import { HOSTFS } from "../config/constants.js";

// "rw" or "ro" for the host's / mounted at /hostfs, or null when it is not mounted.
export function hostfsMount(root = HOSTFS) {
  if (!fs.existsSync(root)) return null;
  try { fs.accessSync(root, fs.constants.W_OK); return "rw"; } catch { return "ro"; }
}

const USER_RE = /^[a-z_][a-z0-9_-]{0,31}$/i;
const KEY_RE = /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp\d+) [A-Za-z0-9+/=]+( [^\r\n]*)?$/;

function findUser(root, username) {
  let text = "";
  try { text = fs.readFileSync(path.join(root, "etc/passwd"), "utf-8"); } catch { return null; }
  for (const line of text.split("\n")) {
    const f = line.split(":");
    if (f[0] === username && f.length >= 6) return { uid: Number(f[2]), gid: Number(f[3]), home: f[5] };
  }
  return null;
}

// Adds a public key to a local account's ~/.ssh/authorized_keys through the host mount,
// so no password is needed. Refuses links and anything outside the host mount.
export function installLocalKey(username, publicKey, { root = HOSTFS, chown = true } = {}) {
  if (!USER_RE.test(username || "")) return { error: "Enter the account's user name." };
  if (!KEY_RE.test(publicKey || "")) return { error: "No server key to install. Create one first." };
  if (hostfsMount(root) === null) return { error: "This server's drive is not shared with the app, so it cannot reach the account." };
  const user = findUser(root, username);
  if (!user || !user.home.startsWith("/")) return { error: `There is no account called ${username} on this server.` };
  try {
    const rootReal = fs.realpathSync(root);
    const homeReal = fs.realpathSync(path.join(root, user.home));
    if (homeReal !== rootReal && !homeReal.startsWith(rootReal + path.sep)) return { error: "That home folder is outside the server drive." };
    const dir = path.join(homeReal, ".ssh");
    const file = path.join(dir, "authorized_keys");
    const bad = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };
    if (bad(dir) || bad(file)) return { error: "~/.ssh or authorized_keys is a link, so nothing was changed." };
    const own = (p) => { if (chown) fs.chownSync(p, user.uid, user.gid); };
    if (!fs.existsSync(dir)) { fs.mkdirSync(dir, { mode: 0o700 }); own(dir); }
    const current = fs.existsSync(file) ? fs.readFileSync(file, "utf-8") : "";
    if (!current.split("\n").some((l) => l.trim() === publicKey.trim())) {
      fs.writeFileSync(file, current + (current && !current.endsWith("\n") ? "\n" : "") + publicKey.trim() + "\n", { mode: 0o600 });
    }
    fs.chmodSync(file, 0o600);
    own(file);
    return { value: { ok: true } };
  } catch (e) {
    if (e.code === "EROFS") return { error: "The server drive is mounted read-only. Reinstall with HOSTFS_WRITE=1 to allow changes." };
    if (e.code === "EPERM" || e.code === "EACCES") return { error: "The app is not allowed to change that account's files." };
    return { error: "Could not write the key." };
  }
}

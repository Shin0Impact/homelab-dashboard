import fs from "fs";
import os from "os";
import net from "net";
import dns from "dns/promises";
import path from "path";
import dgram from "dgram";
import { SETTINGS_FILE } from "../config/constants.js";

// Finds devices on the local network without raw sockets or extra tools: a
// quick TCP connect to every address makes the kernel resolve its MAC address,
// and the resolved entries are then read from /proc/net/arp. Needs the
// dashboard to run with host networking (the default compose file does).

export const KNOWN_FILE = path.join(path.dirname(SETTINGS_FILE), "lan_devices.json");
const SKIP_IFACE = /^(lo|docker\d*|br-|veth|virbr|tailscale|tun|wg|zt)/;
const MAX_HOSTS = 1024;

const ipToInt = (ip) => ip.split(".").reduce((n, o) => n * 256 + Number(o), 0);
const intToIp = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".");
const maskBits = (mask) => ipToInt(mask).toString(2).replace(/0/g, "").length;

const isPrivate = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

// The private IPv4 networks this machine is physically on.
export function localNetworks(ifaces = os.networkInterfaces()) {
  const out = [];
  for (const [name, list] of Object.entries(ifaces)) {
    if (SKIP_IFACE.test(name)) continue;
    for (const a of list || []) {
      if (a.family !== "IPv4" || a.internal || !isPrivate(a.address)) continue;
      out.push({ iface: name, address: a.address, bits: maskBits(a.netmask) });
    }
  }
  return out;
}

// Every host address in the network except ours. Networks bigger than /22 are
// cut down to the /22 around our address so a scan stays quick.
export function hostsOf({ address, bits }) {
  const use = Math.max(bits, 22);
  const size = 2 ** (32 - use);
  const base = Math.floor(ipToInt(address) / size) * size;
  const hosts = [];
  for (let n = base + 1; n < base + size - 1 && hosts.length < MAX_HOSTS; n++) {
    const ip = intToIp(n);
    if (ip !== address) hosts.push(ip);
  }
  return hosts;
}

// Complete (flag 0x2) entries of /proc/net/arp.
export function parseArp(text) {
  const rows = [];
  for (const line of text.split("\n").slice(1)) {
    const [ip, , flags, mac, , iface] = line.trim().split(/\s+/);
    if (!ip || !mac || mac === "00:00:00:00:00:00" || !(parseInt(flags, 16) & 2)) continue;
    rows.push({ ip, mac: mac.toLowerCase(), iface });
  }
  return rows;
}

// Phones and laptops often use a random per-network address. Those have the
// "locally administered" bit set in the first byte.
export const isRandomMac = (mac) => (parseInt(mac.slice(0, 2), 16) & 2) === 2;

function poke(ip, ms = 400) {
  return new Promise((resolve) => {
    const s = net.connect({ host: ip, port: 443 });
    const done = () => { s.destroy(); resolve(); };
    s.setTimeout(ms, done);
    s.on("connect", done);
    s.on("error", done);
  });
}

async function sweep(hosts) {
  let i = 0;
  const worker = async () => { while (i < hosts.length) await poke(hosts[i++]); };
  await Promise.all(Array.from({ length: 96 }, worker));
}

async function nameOf(ip) {
  try {
    const names = await Promise.race([dns.reverse(ip), new Promise((_, no) => setTimeout(no, 600))]);
    return names[0] || "";
  } catch {
    return "";
  }
}

function readKnown() {
  try { return JSON.parse(fs.readFileSync(KNOWN_FILE, "utf8")); } catch { return {}; }
}
function writeKnown(k) {
  fs.writeFileSync(KNOWN_FILE, JSON.stringify(k, null, 2), { mode: 0o600 });
}

export function setDeviceName(mac, name) {
  const known = readKnown();
  const key = String(mac).toLowerCase();
  if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(key)) return false;
  known[key] = { ...(known[key] || {}), name: String(name || "").trim().slice(0, 60) };
  writeKnown(known);
  return true;
}

let cache = null;

export async function scanLan({ force = false } = {}) {
  if (!force && cache && Date.now() - cache.at < 20000) return cache.data;
  const nets = localNetworks();
  if (!nets.length) {
    return { networks: [], devices: [], error: "No local network found. The dashboard needs host networking to see it." };
  }
  for (const n of nets) await sweep(hostsOf(n));
  let arp = [];
  try { arp = parseArp(fs.readFileSync("/proc/net/arp", "utf8")); } catch { /* not on Linux */ }
  const ifaces = new Set(nets.map((n) => n.iface));
  const live = arp.filter((r) => ifaces.has(r.iface));
  const known = readKnown();
  const now = Date.now();
  const seen = new Set();
  const found = [];
  for (const r of live) {
    if (seen.has(r.mac)) continue;
    seen.add(r.mac);
    found.push(r);
  }
  const hostnames = await Promise.all(found.map((r) => nameOf(r.ip)));
  found.forEach((r, i) => {
    const k = known[r.mac] || {};
    known[r.mac] = { ...k, ip: r.ip, hostname: hostnames[i] || k.hostname || "", first: k.first || now, last: now };
  });
  writeKnown(known);
  const devices = Object.entries(known).map(([mac, k]) => ({
    mac,
    ip: k.ip,
    name: k.name || "",
    hostname: k.hostname || "",
    random: isRandomMac(mac),
    online: seen.has(mac),
    isNew: seen.has(mac) && now - (k.first || now) < 24 * 3600 * 1000,
    first: k.first,
    last: k.last,
  }));
  devices.sort((a, b) => Number(b.online) - Number(a.online) || ipToInt(a.ip || "0.0.0.0") - ipToInt(b.ip || "0.0.0.0"));
  const data = { networks: nets.map((n) => ({ iface: n.iface, address: n.address, bits: n.bits })), devices, error: "" };
  cache = { at: now, data };
  return data;
}

export function forgetDevice(mac) {
  const known = readKnown();
  delete known[String(mac).toLowerCase()];
  writeKnown(known);
  cache = null;
}

// A Wake-on-LAN "magic packet": six 0xFF bytes, then the MAC address sixteen times.
export function magicPacket(mac) {
  const bytes = Buffer.from(String(mac).replace(/[:-]/g, ""), "hex");
  if (bytes.length !== 6) throw new Error("Invalid MAC address");
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array.from({ length: 16 }, () => bytes)]);
}

export const broadcastOf = ({ address, bits }) => {
  const size = 2 ** (32 - bits);
  return intToIp(Math.floor(ipToInt(address) / size) * size + size - 1);
};

export function wakeDevice(mac) {
  const packet = magicPacket(mac);
  const targets = new Set(["255.255.255.255", ...localNetworks().map(broadcastOf)]);
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket("udp4");
    socket.once("error", (e) => { socket.close(); reject(e); });
    socket.bind(() => {
      socket.setBroadcast(true);
      let left = targets.size;
      for (const ip of targets) {
        socket.send(packet, 9, ip, () => { if (--left === 0) { socket.close(); resolve(); } });
      }
    });
  });
}

import fs from "fs";
import path from "path";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { USERS_FILE } from "../config/constants.js";

// Web push to phones and browsers. VAPID keys are created on first use and
// kept in data/vapid.json; subscriptions live in data/push.json.
const DIR = path.dirname(USERS_FILE);
const KEYS = path.join(DIR, "vapid.json");
const SUBS = path.join(DIR, "push.json");

const writeSecure = (file, data) => {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
};

let keys;
export function vapidKeys() {
  if (keys) return keys;
  try {
    keys = JSON.parse(fs.readFileSync(KEYS, "utf-8"));
  } catch {
    keys = generateVAPIDKeys();
    writeSecure(KEYS, keys);
  }
  return keys;
}
export const publicKey = () => vapidKeys().publicKey;

export const readSubs = () => { try { return JSON.parse(fs.readFileSync(SUBS, "utf-8")); } catch { return []; } };

export function validSubscription(s) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === "https:" && typeof s.keys?.p256dh === "string" && typeof s.keys?.auth === "string" && s.endpoint.length < 1000;
  } catch {
    return false;
  }
}

export function addSub(sub, user, ua = "") {
  const subs = readSubs().filter((s) => s.endpoint !== sub.endpoint);
  subs.push({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, user, ua: String(ua).slice(0, 120), created: Date.now() });
  writeSecure(SUBS, subs.slice(-50));
}
export function removeSub(endpoint) {
  writeSecure(SUBS, readSubs().filter((s) => s.endpoint !== endpoint));
}

// Sends to every subscribed device. Dead subscriptions (404/410) are removed.
export async function sendPush(title, body, send = sendNotification) {
  const subs = readSubs();
  if (!subs.length) return [];
  const k = vapidKeys();
  const opts = { vapidDetails: { subject: process.env.VAPID_SUBJECT || "mailto:admin@homelab.local", publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 3600 };
  const payload = JSON.stringify({ title, body, tag: "homelab-alert", url: "/" });
  const dead = [];
  const results = await Promise.all(subs.map(async (s) => {
    try {
      await send(s, payload, opts);
      return { ok: true };
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) dead.push(s.endpoint);
      return { ok: false, error: `push service answered ${err.statusCode || "an error"}` };
    }
  }));
  if (dead.length) writeSecure(SUBS, readSubs().filter((s) => !dead.includes(s.endpoint)));
  return results;
}

import fs from "fs";
import path from "path";
import {
  DATA_FILE,
  USERS_FILE,
  SETTINGS_FILE,
  STACKS_DIR,
  DEFAULT_SETTINGS,
  DEFAULT_FEATURES,
  GITHUB_TOKEN_FILE,
} from "../config/constants.js";

// Writes go to a temp file then rename over the target, so a crash or full
// disk mid-write can never leave a truncated JSON file behind.
function atomicWrite(file, content, mode) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, content, mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}

export class StorageCorruptError extends Error {}

// A missing file is "empty"; an unreadable/corrupt one is an error. Treating
// corruption as "no users" used to re-open first-run setup to anyone.
function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch (err) {
    try {
      fs.copyFileSync(file, `${file}.corrupt-${Date.now()}`);
    } catch {
      /* best effort */
    }
    throw new StorageCorruptError(`${file} is unreadable: ${err.message}`);
  }
}

export function initStorage() {
  if (!fs.existsSync(DATA_FILE)) {
    atomicWrite(DATA_FILE, JSON.stringify([], null, 2));
  }
  if (!fs.existsSync(STACKS_DIR)) {
    fs.mkdirSync(STACKS_DIR, { recursive: true });
  }
}

export function getCustomServices() {
  try {
    return readJson(DATA_FILE, []);
  } catch {
    return [];
  }
}

export function saveCustomServices(data) {
  atomicWrite(DATA_FILE, JSON.stringify(data, null, 2));
}

const ORDER_FILE = path.join(path.dirname(DATA_FILE), "service-order.json");

export function getServiceOrder() {
  try {
    const keys = readJson(ORDER_FILE, []);
    return Array.isArray(keys) ? keys : [];
  } catch {
    return [];
  }
}

export function saveServiceOrder(keys) {
  atomicWrite(ORDER_FILE, JSON.stringify(keys));
}

// Throws StorageCorruptError if users.json exists but can't be parsed.
export function getUsers() {
  const users = readJson(USERS_FILE, []);
  if (!Array.isArray(users)) {
    throw new StorageCorruptError("users.json is not an array");
  }
  return users;
}

export function saveUsers(usersData) {
  atomicWrite(USERS_FILE, JSON.stringify(usersData, null, 2), 0o600);
}

export function getSettings() {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) {
      atomicWrite(SETTINGS_FILE, JSON.stringify(DEFAULT_SETTINGS, null, 2));
      return DEFAULT_SETTINGS;
    }
    return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf-8"));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function getFeatures() {
  const f = getSettings().features;
  return { ...DEFAULT_FEATURES, ...(f && typeof f === "object" ? f : {}) };
}

// Express middleware: refuses the request when an admin has turned the feature off.
export const featureGate = (key) => (req, res, next) =>
  getFeatures()[key] ? next() : res.status(403).json({ message: "This feature is turned off in Settings." });

export function saveSettings(settingsData) {
  atomicWrite(SETTINGS_FILE, JSON.stringify(settingsData, null, 2));
}

// A GitHub token (no scopes needed) raises the update-check limit. Kept in the data folder, never sent back to the browser.
export function getGithubToken() {
  try { return fs.readFileSync(GITHUB_TOKEN_FILE, "utf-8").trim(); } catch { return ""; }
}

export function saveGithubToken(token) {
  if (!token) { try { fs.rmSync(GITHUB_TOKEN_FILE); } catch { /* none saved */ } return; }
  atomicWrite(GITHUB_TOKEN_FILE, token, 0o600);
}

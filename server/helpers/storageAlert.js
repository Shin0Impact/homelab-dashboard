import fs from "fs";

// Reads the result file written by the host's storage check script, for example
// {"ok":false,"message":"4TB drive is not mounted...","checked":"2026-12-09T14:52:00+02:00"}
export const STORAGE_FILE = process.env.STORAGE_ALERT_FILE || "/opt/appdata/homelab-alerts/storage.json";
export const STALE_MS = 30 * 60 * 1000;

// Pure: raw is the file text or null when missing. state is one of ok, problem, stale, missing, invalid.
export function interpret(raw, now = Date.now(), mtimeMs = null) {
  if (raw === null) return { state: "missing", message: "The storage check has not written its result file." };
  let j;
  try { j = JSON.parse(raw); } catch { return { state: "invalid", message: "The storage check result could not be read." }; }
  if (!j || typeof j.ok !== "boolean") return { state: "invalid", message: "The storage check result could not be read." };
  const t = Date.parse(j.checked);
  const checkedAt = Number.isFinite(t) ? t : mtimeMs;
  const message = typeof j.message === "string" ? j.message.slice(0, 500) : "";
  if (checkedAt === null || now - checkedAt > STALE_MS) return { state: "stale", message: "The storage check is not running. Its last result is more than 30 minutes old.", checkedAt, last: { ok: j.ok, message } };
  return { state: j.ok ? "ok" : "problem", message, checkedAt };
}

export function readStorageAlert(file = STORAGE_FILE, now = Date.now()) {
  let raw = null, mtime = null;
  try { raw = fs.readFileSync(file, "utf-8"); mtime = fs.statSync(file).mtimeMs; } catch { /* missing */ }
  return interpret(raw, now, mtime);
}

import { useSyncExternalStore } from "react"

// Network speeds can be read as megabits (how connections are sold) or megabytes
// (how downloads are shown). The server measures KB/s. The choice is kept per browser.
const KEY = "homelab.rateUnit"
const listeners = new Set()
const read = () => { try { return localStorage.getItem(KEY) === "mbs" ? "mbs" : "mbps" } catch { return "mbps" } }

export function setRateUnit(unit) {
  try { localStorage.setItem(KEY, unit) } catch { /* private mode */ }
  listeners.forEach((l) => l())
}
export const useRateUnit = () => useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, read, () => "mbps")

export const UNIT_LABEL = { mbps: "Mbps", mbs: "MB/s" }

// kbs is KB per second as the server reports it.
export const toRate = (kbs, unit) => (unit === "mbs" ? kbs / 1024 : (kbs * 8) / 1024)
export function fmtRate(kbs, unit) {
  const v = toRate(kbs, unit)
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${UNIT_LABEL[unit]}`
}

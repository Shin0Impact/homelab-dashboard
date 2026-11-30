import { useSyncExternalStore } from "react"
import { pickHost, swapUrl } from "./homeNetworkCore"

const KEY = "homelab_home_network"
const DEFAULTS = { enabled: false, home: "", away: "" }

let cfg = load()
let where = "unknown" // "home" | "away" | "unknown"
let note = "" // why detection can't run, when it can't
let version = 0
let started = false
const subs = new Set()

function load() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) } } catch { return { ...DEFAULTS } }
}
function emit() { version++; subs.forEach((f) => f()) }

export function getConfig() { return cfg }
export function setConfig(patch) {
  cfg = { ...cfg, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(cfg)) } catch { /* private mode */ }
  where = "unknown"
  emit()
  detect()
}

// The browser can't read the Wi-Fi name, so "at home" means "the home address answers".
export async function detect() {
  if (!cfg.enabled || !cfg.home) { where = "unknown"; note = ""; return emit() }
  if (window.location.protocol !== "http:") {
    // Browsers will not let an https page probe a plain-http address, so "at home" cannot be
    // checked here. Links use the away address when one is set, otherwise the address this
    // page was opened on (the tailnet name when it is opened through Tailscale).
    where = cfg.away ? "away" : "unknown"
    note = "This page is open over https, which browsers stop from checking your home address. Links use " + (cfg.away ? "the away address" : "the address you opened this page on") + " instead."
    return emit()
  }
  note = ""
  const port = window.location.port ? `:${window.location.port}` : ""
  let next
  try {
    await fetch(`http://${cfg.home}${port}/favicon.svg?_=${Date.now()}`, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(1500) })
    next = "home"
  } catch {
    next = "away"
  }
  if (next !== where) { where = next; emit() }
}

function start() {
  if (started || typeof window === "undefined") return
  started = true
  const recheck = () => { if (cfg.enabled) detect() }
  window.addEventListener("online", recheck)
  window.addEventListener("offline", recheck)
  window.addEventListener("focus", recheck)
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") recheck() })
  setInterval(recheck, 30000)
  recheck()
}

// What links should use right now.
export function currentHost() { return pickHost(cfg, where, window.location.hostname) }
export function swapHost(url) { return swapUrl(url, cfg, where, window.location.hostname) }

// Subscribe a component so it re-renders when the config or location changes.
export function useHomeNetwork() {
  start()
  useSyncExternalStore(
    (f) => { subs.add(f); return () => subs.delete(f) },
    () => version,
  )
  return { ...cfg, where, note }
}

// Pure helpers for the home/away link switch (no browser APIs, so they can be tested).

// Which host links should use right now.
// cfg: { enabled, home, away }   where: "home" | "away" | "unknown"   pageHost: window.location.hostname
export function pickHost(cfg, where, pageHost) {
  if (!cfg || !cfg.enabled || !cfg.home) return pageHost
  if (where === "home") return cfg.home
  if (where === "away") return cfg.away || pageHost
  return pageHost
}

// Rewrites a stored link when it points at the home address, the away address
// or the address this page was opened on. Any other site is left alone.
export function swapUrl(url, cfg, where, pageHost) {
  if (!url || !cfg || !cfg.enabled || !cfg.home) return url
  let parsed
  try { parsed = new URL(url) } catch { return url }
  const known = [cfg.home, cfg.away, pageHost].filter(Boolean)
  if (!known.includes(parsed.hostname)) return url
  const target = pickHost(cfg, where, pageHost)
  if (!target || target === parsed.hostname) return url
  parsed.hostname = target
  return parsed.toString()
}

// Accepts "192.168.1.10", "server.local", or a pasted URL, and returns just the host.
export function cleanHost(input) {
  let v = String(input || "").trim()
  if (!v) return ""
  v = v.replace(/^[a-z]+:\/\//i, "").split(/[/?#]/)[0].replace(/:\d+$/, "")
  return /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(v) ? v : ""
}

// Apps published on a port speak plain http, whatever the dashboard itself is
// served over. Copying the page's https here made every app link fail.
export function appUrl(host, port) {
  return `http://${host}:${port}`
}

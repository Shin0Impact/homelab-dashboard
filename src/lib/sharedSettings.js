import { apiFetch, authFetch } from "./api"

// Theme, accent colour, categories and refresh rate are shared by every device
// that uses this dashboard. They are read from the server on every load (and
// whenever the tab comes back to the front), and written back when an admin
// changes them.
//
// A signed-in viewer cannot write shared settings, so a viewer's own choice
// stays on that device (flagged here) instead of being overwritten on reload.
const LOCAL_FLAG = "homelab_appearance_local"

export const appearanceIsLocal = () => {
  try { return localStorage.getItem(LOCAL_FLAG) === "1" } catch { return false }
}
const setLocalFlag = (on) => {
  try {
    if (on) localStorage.setItem(LOCAL_FLAG, "1")
    else localStorage.removeItem(LOCAL_FLAG)
  } catch { /* private mode */ }
}

export async function fetchSharedSettings() {
  try {
    const r = await apiFetch("/api/settings")
    return r.ok ? await r.json() : null
  } catch {
    return null
  }
}

// Subset to apply from the server; leaves theme/accent alone for a viewer who chose their own.
export function pickFromServer(data) {
  if (!data || typeof data !== "object") return null
  const out = { ...data }
  delete out.amoled
  if (appearanceIsLocal()) { delete out.theme; delete out.accent }
  return out
}

export async function saveAppearance(change, isAdmin) {
  if (!isAdmin) { setLocalFlag(true); return }
  setLocalFlag(false)
  try {
    await authFetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(change),
    })
  } catch (e) {
    console.error("Could not save appearance to the server", e)
  }
}

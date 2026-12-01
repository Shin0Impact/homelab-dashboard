import { useEffect, useState } from "react"
import { authFetch } from "./api"

// What the server reports about itself to admins, e.g. how the server drive is mounted.
export function useSystemInfo(enabled = true) {
  const [info, setInfo] = useState({ hostfsMount: undefined })
  useEffect(() => {
    if (!enabled) return
    let alive = true
    authFetch("/api/settings/system").then((r) => (r.ok ? r.json() : null)).then((d) => { if (alive && d) setInfo(d) }).catch(() => {})
    return () => { alive = false }
  }, [enabled])
  return info
}

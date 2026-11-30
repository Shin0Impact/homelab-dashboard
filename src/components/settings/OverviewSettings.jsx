import React, { useEffect, useState, useCallback } from "react"
import { authFetch } from "../../lib/api"
import { HomeConfig } from "../dashboard/HomeConfig"

// Home's bookmarks, widgets, uptime monitors and alerts. Lives in Settings now.
export function OverviewSettings() {
  const [doc, setDoc] = useState(null)
  const [version, setVersion] = useState(0)
  const load = useCallback(async () => {
    try {
      const r = await authFetch("/api/homepage")
      if (r.ok) { setDoc(await r.json()); setVersion((v) => v + 1) }
    } catch { /* keep what we have */ }
  }, [])
  useEffect(() => { load() }, [load])
  if (!doc) return <p className="text-sm text-muted-foreground">Loading…</p>
  return <HomeConfig key={version} initial={doc} onSaved={load} />
}

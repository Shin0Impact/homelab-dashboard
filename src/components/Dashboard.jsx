import React, { useState, useEffect } from "react"
import { Search, Plus, Store, Upload, RefreshCw } from "lucide-react"
import { useDynamicPolling } from "./UIHelpers"
import { RackHeader } from "./dashboard/RackHeader"
import { ServiceTile } from "./dashboard/ServiceTile"
import { HomeSections } from "./dashboard/HomeSections"
import { authFetch } from "../lib/api"

const isOnlineFn = (s) => s.online || s.status === "online" || s.state === "running"

export function Dashboard({ services = [], onRefresh, isAdmin = false, onNavigate }) {
  const [query, setQuery] = useState("")
  const [loadingMap, setLoadingMap] = useState({})
  const [tailscale, setTailscale] = useState({ connected: false, devicesCount: 0, loading: true })
  const [storage, setStorage] = useState({ drives: [], loading: true })

  const fetchTailscale = async () => {
    try {
      const res = await authFetch("/api/tailscale")
      if (res.ok) setTailscale({ ...(await res.json()), loading: false })
    } catch {
      setTailscale({ connected: false, devicesCount: 0, loading: false })
    }
  }
  const fetchStorage = async () => {
    try {
      const res = await authFetch("/api/storage")
      if (res.ok) setStorage({ ...(await res.json()), loading: false })
    } catch {
      setStorage({ drives: [], loading: false })
    }
  }

  useEffect(() => {
    fetchTailscale()
    fetchStorage()
  }, [])

  useDynamicPolling(() => {
    if (onRefresh) onRefresh()
    fetchTailscale()
    fetchStorage()
  })

  const onlineCount = services.filter(isOnlineFn).length
  const favorites = services
    .filter((s) => s.is_favorite || s.favorite)
    .filter((s) => s.name?.toLowerCase().includes(query.toLowerCase()))

  const groups = favorites.reduce((acc, s) => {
    const key = s.category || "Other"
    ;(acc[key] ||= []).push(s)
    return acc
  }, {})

  const toggle = async (service) => {
    if (!isAdmin) return
    const action = isOnlineFn(service) ? "stop" : "start"
    setLoadingMap((m) => ({ ...m, [service.id]: true }))
    try {
      const res = await authFetch(`/api/containers/${service.id}/${action}`, { method: "POST" })
      if (res.ok && onRefresh) await onRefresh()
    } catch (err) {
      console.error(`Failed to ${action} container:`, err)
    } finally {
      setLoadingMap((m) => ({ ...m, [service.id]: false }))
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-8 p-4 sm:p-6 md:p-8">
      <RackHeader totalContainers={services.length} onlineCount={onlineCount} storage={storage} tailscale={tailscale} />

      {isAdmin && onNavigate && (
        <section className="flex flex-wrap gap-2" aria-label="Quick actions">
          <button onClick={() => onNavigate("stacks", "new")} className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"><Plus className="h-4 w-4" /> New stack</button>
          <button onClick={() => onNavigate("apps")} className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm hover:bg-secondary"><Store className="h-4 w-4" /> Install an app</button>
          <button onClick={() => onNavigate("files")} className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm hover:bg-secondary"><Upload className="h-4 w-4" /> Upload files</button>
          <button onClick={() => onNavigate("maintenance")} className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm hover:bg-secondary"><RefreshCw className="h-4 w-4" /> Check for updates</button>
        </section>
      )}

      <section className="space-y-4" aria-label="Favorite services">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Favorites</h2>
          <label className="flex w-full max-w-xs items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter favorites"
              aria-label="Filter favorites"
              className="w-full bg-transparent outline-none placeholder:text-muted-foreground"
            />
          </label>
        </div>

        {Object.keys(groups).length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            {services.some((s) => s.is_favorite || s.favorite)
              ? "No favorites match that filter."
              : "Nothing pinned here yet. Open Services and star the containers you want on this page, or press Ctrl K to jump to any of them."}
          </p>
        ) : (
          Object.entries(groups).map(([category, list]) => (
            <div key={category} className="space-y-2">
              <h3 className="pt-2 text-sm font-medium text-muted-foreground">{category}</h3>
              <div className="grid grid-cols-1 gap-2 min-[520px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {list.map((s) => (
                  <ServiceTile key={s.id} service={s} isOnline={isOnlineFn(s)} isLoading={!!loadingMap[s.id]} onToggle={toggle} isAdmin={isAdmin} />
                ))}
              </div>
            </div>
          ))
        )}
      </section>

      <HomeSections isAdmin={isAdmin} />
    </div>
  )
}

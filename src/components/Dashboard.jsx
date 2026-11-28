import React, { useState, useEffect } from "react"
import { Search, Plus, Store, Upload, RefreshCw } from "lucide-react"
import { useDynamicPolling } from "./UIHelpers"
import { HomeGreeting, QuickResources, ServiceActivity } from "./dashboard/RackHeader"
import { ServiceTile } from "./dashboard/ServiceTile"
import { HomeSections } from "./dashboard/HomeSections"
import { authFetch } from "../lib/api"
import { getLaunchUrl } from "../lib/utils"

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
  const match = (s) => s.name?.toLowerCase().includes(query.toLowerCase())
  const isFav = (s) => s.is_favorite || s.favorite
  // Apps are the services that have a web page to open; the rest run in the background.
  const apps = services.filter((s) => getLaunchUrl(s)).filter(match).sort((a, b) => a.name.localeCompare(b.name))
  const pinned = apps.filter(isFav)
  const others = apps.filter((s) => !isFav(s))
  const background = services.filter((s) => !getLaunchUrl(s)).filter(match).sort((a, b) => a.name.localeCompare(b.name))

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

  const tile = (s) => <ServiceTile key={s.id} service={s} isOnline={isOnlineFn(s)} isLoading={!!loadingMap[s.id]} onToggle={toggle} isAdmin={isAdmin} />
  const grid = "grid grid-cols-1 gap-2.5 min-[520px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-8 p-4 sm:p-6 md:p-8">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(360px,480px)] min-[1500px]:grid-cols-[minmax(0,1fr)_minmax(0,760px)] lg:items-start">
        <div className="space-y-6">
          <HomeGreeting totalContainers={services.length} onlineCount={onlineCount} tailscale={tailscale} />
          {isAdmin && onNavigate && (
            <section className="flex flex-wrap gap-2" aria-label="Quick actions">
              <button onClick={() => onNavigate("stacks", "new")} className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"><Plus className="h-4 w-4" /> New stack</button>
              <button onClick={() => onNavigate("apps")} className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm hover:bg-secondary"><Store className="h-4 w-4" /> Install an app</button>
              <button onClick={() => onNavigate("files")} className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm hover:bg-secondary"><Upload className="h-4 w-4" /> Upload files</button>
              <button onClick={() => onNavigate("maintenance")} className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm hover:bg-secondary"><RefreshCw className="h-4 w-4" /> Check for updates</button>
            </section>
          )}
        </div>
        <QuickResources storage={storage} />
      </div>

      <section className="space-y-5" aria-label="Apps">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Apps <span className="ml-1 text-sm font-normal text-muted-foreground">{apps.length} with a web page</span></h2>
          <label className="flex w-full max-w-xs items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter apps" aria-label="Filter apps" className="w-full bg-transparent outline-none placeholder:text-muted-foreground" />
          </label>
        </div>

        {apps.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            {query ? "No apps match that filter." : "No running container has a web port yet. Install one from the App Store or add a stack."}
          </p>
        ) : (
          <>
            {pinned.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium text-muted-foreground">Pinned</h3>
                <div className={grid}>{pinned.map(tile)}</div>
              </div>
            )}
            {others.length > 0 && (
              <div className="space-y-2">
                {pinned.length > 0 && <h3 className="text-sm font-medium text-muted-foreground">Everything else</h3>}
                <div className={grid}>{others.map(tile)}</div>
              </div>
            )}
          </>
        )}

        {background.length > 0 && (
          <details className="rounded-xl border border-border bg-card/50 px-4 py-3">
            <summary className="cursor-pointer text-sm text-muted-foreground">Running in the background ({background.length}), no web page</summary>
            <div className={`${grid} mt-3`}>{background.map(tile)}</div>
          </details>
        )}
      </section>

      <HomeSections isAdmin={isAdmin} />

      <ServiceActivity />
    </div>
  )
}

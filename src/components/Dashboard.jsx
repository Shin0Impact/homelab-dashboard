import React, { useState, useEffect, useMemo, lazy, Suspense } from "react"
import { useSelector } from "react-redux"
import { Search, Plus, Store, Upload, RefreshCw, Check, LayoutGrid, List, StretchHorizontal, ArrowUpDown } from "lucide-react"
import { useDynamicPolling } from "./UIHelpers"
import { HomeGreeting, QuickResources, ServiceActivity } from "./dashboard/RackHeader"
import { ServiceTile } from "./dashboard/ServiceTile"
import { SortableTiles, tileKey } from "./dashboard/SortableTiles"
import { DriveWatch } from "./dashboard/DriveWatch"
import { StorageAlert } from "./dashboard/StorageAlert"
import { PowerCard } from "./dashboard/PowerCard"
import { HomeSections } from "./dashboard/HomeSections"
import { authFetch } from "../lib/api"
import { getLaunchUrl } from "../lib/utils"
import { LogModal } from "./LogModal"
import { useToast } from "./Toast"

const TerminalModal = lazy(() => import("./TerminalModal").then((m) => ({ default: m.TerminalModal })))

const VIEWS = [
  { key: "cards", label: "Cards", icon: StretchHorizontal },
  { key: "grid", label: "Square grid", icon: LayoutGrid },
  { key: "list", label: "Detailed list", icon: List },
]
const VIEW_KEY = "homelab_apps_view"
const readView = () => {
  try { const v = localStorage.getItem(VIEW_KEY); return VIEWS.some((x) => x.key === v) ? v : "cards" } catch { return "cards" }
}

const isOnlineFn = (s) => s.online || s.status === "online" || s.state === "running"

export function Dashboard({ services = [], onRefresh, isAdmin = false, onNavigate }) {
  const [query, setQuery] = useState("")
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(null)
  const toast = useToast()
  const activity = useSelector((st) => st.telemetry.servicesTelemetry)
  // Apps with something recent in Activity, by container name.
  const hot = useMemo(() => Object.fromEntries(Object.values(activity || {}).filter((d) => d?.hot && d.container).map((d) => [d.container.toLowerCase(), `${d.label}: ${d.detail}`])), [activity])
  const [view, setView] = useState(readView)
  const [logs, setLogs] = useState(null)
  const [shell, setShell] = useState(null)
  const chooseView = (v) => { setView(v); try { localStorage.setItem(VIEW_KEY, v) } catch { /* private mode */ } }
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

  // How many updates are waiting (stacks and this app), for the button below. The server
  // keeps its own answer for a while, so asking now and then is cheap.
  const [updates, setUpdates] = useState(null)
  useEffect(() => {
    if (!isAdmin) return
    let live = true
    const load = async () => {
      try {
        const res = await authFetch("/api/updates")
        if (!res.ok || !live) return
        const j = await res.json()
        setUpdates((j.stacks || []).filter((x) => x.hasUpdate).length + (j.self?.available ? 1 : 0))
      } catch { /* leave the last answer */ }
    }
    load()
    const t = setInterval(load, 10 * 60 * 1000)
    return () => { live = false; clearInterval(t) }
  }, [isAdmin])

  useDynamicPolling(() => {
    if (onRefresh) onRefresh()
    fetchTailscale()
    fetchStorage()
  })

  const containers = services.filter((s) => !s.isCustom) // links to other pages are not containers
  const onlineCount = containers.filter(isOnlineFn).length
  const match = (s) => s.name?.toLowerCase().includes(query.toLowerCase())
  const isFav = (s) => s.is_favorite || s.favorite
  // Apps are the services that have a web page to open; the rest run in the background.
  // Saved order first (set by dragging), then the rest by name.
  const rank = (s) => (saved ? saved.indexOf(tileKey(s)) : s.order ?? -1)
  const byOrder = (a, b) => {
    const ra = rank(a), rb = rank(b)
    if (ra !== rb) return (ra < 0 ? Infinity : ra) - (rb < 0 ? Infinity : rb)
    return (a.name || "").localeCompare(b.name || "")
  }
  const apps = services.filter((s) => getLaunchUrl(s)).filter(match).sort(byOrder)
  const pinned = apps.filter(isFav)
  const others = apps.filter((s) => !isFav(s))
  const background = services.filter((s) => !getLaunchUrl(s)).filter(match).sort((a, b) => (a.name || "").localeCompare(b.name || ""))

  const saveOrder = async (group, keys) => {
    const rest = [...pinned, ...others].filter((s) => !group.includes(s)).map(tileKey)
    const all = group === pinned ? [...keys, ...rest] : [...pinned.map(tileKey), ...keys]
    setSaved(all)
    try {
      const res = await authFetch("/api/services/order", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys: all }) })
      if (!res.ok) throw new Error("Could not save the order")
    } catch (err) {
      toast.error(err.message)
    }
  }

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

  const onAction = async (service, kind) => {
    if (kind === "logs") return setLogs(service)
    if (kind === "shell") return setShell(service)
    if (kind === "containers") return onNavigate?.("containers")
    if (kind !== "restart") return
    setLoadingMap((m) => ({ ...m, [service.id]: true }))
    try {
      const res = await authFetch(`/api/containers/${encodeURIComponent(service.id)}/restart`, { method: "POST" })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Restart failed")
      toast.success(`${service.name} restarted`)
      if (onRefresh) await onRefresh()
    } catch (err) {
      toast.error(`${service.name}: ${err.message}`)
    } finally {
      setLoadingMap((m) => ({ ...m, [service.id]: false }))
    }
  }

  const tile = (s) => <ServiceTile key={s.id} variant={view} service={s} isOnline={isOnlineFn(s)} isLoading={!!loadingMap[s.id]} onToggle={toggle} onAction={onAction} isAdmin={isAdmin} attention={hot[(s.containerName || s.name || "").toLowerCase()]} />
  const group = (list) => editing && !query
    ? <SortableTiles items={list} render={tile} list={view === "list"} onMove={(keys) => saveOrder(list, keys)} />
    : list.map(tile)
  const grid = {
    cards: "grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-3 2xl:grid-cols-4",
    grid: "grid grid-cols-3 gap-x-2.5 gap-y-4 min-[480px]:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8",
    list: "overflow-hidden divide-y divide-border rounded-xl border border-border bg-card",
  }[view]
  const listHead = view === "list" && (
    <div className="hidden grid-cols-[minmax(0,2fr)_6rem_5rem_minmax(0,2fr)_4.5rem] gap-3 border-b border-border px-4 pb-2 text-xs text-muted-foreground md:grid">
      <span>Name</span><span>Status</span><span>Port</span><span>Image</span><span />
    </div>
  )

  return (
    <div className="w-full space-y-6 p-4 sm:p-6 md:space-y-8 md:p-8">
      <div className="grid gap-3 md:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(420px,560px)] lg:items-center">
        <div className="space-y-6">
          <HomeGreeting totalContainers={containers.length} onlineCount={onlineCount} tailscale={tailscale} />
          {isAdmin && onNavigate && (
            <section className="hidden flex-wrap gap-2 md:flex" aria-label="Quick actions">
              <button onClick={() => onNavigate("stacks", "new")} className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"><Plus className="h-4 w-4" /> New stack</button>
              <button onClick={() => onNavigate("apps")} className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm hover:bg-secondary"><Store className="h-4 w-4" /> Install an app</button>
              <button onClick={() => onNavigate("files")} className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm hover:bg-secondary"><Upload className="h-4 w-4" /> Upload files</button>
              <button
                onClick={() => onNavigate("maintenance")}
                className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm ${updates > 0 ? "border-primary bg-primary/15 font-medium text-primary hover:bg-primary/25" : "border-border bg-card hover:bg-secondary"}`}
              >
                {updates === 0 ? <Check className="h-4 w-4 text-chart-2" /> : <RefreshCw className="h-4 w-4" />}
                {updates > 0 ? `${updates} update${updates === 1 ? "" : "s"} available` : updates === 0 ? "Up to date" : "Check for updates"}
              </button>
            </section>
          )}
        </div>
        <QuickResources storage={storage} />
      </div>

      <StorageAlert isAdmin={isAdmin} />
      <DriveWatch isAdmin={isAdmin} />

      <section className="space-y-5" aria-label="Apps">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 className="text-lg font-semibold">Apps <span className="ml-1 text-sm font-normal text-muted-foreground">{apps.length}</span></h2>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm sm:w-64 sm:flex-none">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter apps" aria-label="Filter apps" className="w-full bg-transparent outline-none placeholder:text-muted-foreground" />
            </label>
            {isAdmin && (
              <button onClick={() => setEditing((v) => !v)} aria-pressed={editing} title="Drag apps into a new order"
                className={`flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm ${editing ? "border-primary bg-primary/15 text-primary" : "border-border bg-card text-muted-foreground hover:text-foreground"}`}>
                <ArrowUpDown className="h-4 w-4" />{editing ? "Done" : "Reorder"}
              </button>
            )}
            <div role="group" aria-label="Apps layout" className="flex rounded-full border border-border bg-card p-0.5">
              {VIEWS.map((v) => (
                <button key={v.key} onClick={() => chooseView(v.key)} aria-pressed={view === v.key} aria-label={v.label} title={v.label}
                  className={`flex h-8 w-9 items-center justify-center rounded-full ${view === v.key ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}>
                  <v.icon className="h-4 w-4" />
                </button>
              ))}
            </div>
          </div>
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
                {listHead}<div className={grid}>{group(pinned)}</div>
              </div>
            )}
            {others.length > 0 && (
              <div className="space-y-2">
                {pinned.length > 0 && <h3 className="text-sm font-medium text-muted-foreground">Everything else</h3>}
                {pinned.length === 0 && listHead}<div className={grid}>{group(others)}</div>
              </div>
            )}
          </>
        )}

        {background.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">Running in the background ({background.length}), no web page</summary>
            <div className="mt-3">{listHead}<div className={grid}>{background.map(tile)}</div></div>
          </details>
        )}
      </section>

      <HomeSections isAdmin={isAdmin} onNavigate={onNavigate} />

      <ServiceActivity />

      <PowerCard isAdmin={isAdmin} />
      {logs && <LogModal container={logs} onClose={() => setLogs(null)} />}
      {shell && (
        <Suspense fallback={null}>
          <TerminalModal container={shell} onClose={() => setShell(null)} />
        </Suspense>
      )}
    </div>
  )
}

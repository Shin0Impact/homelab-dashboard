import React, { useState, lazy, Suspense } from "react"
import { Play, Square, RotateCw, ScrollText, SquareTerminal, Loader2, ExternalLink, Copy } from "lucide-react"
import { authFetch } from "../lib/api"
import { getLaunchUrl } from "../lib/utils"
import { ServiceIcon, StatusDot, glass } from "./UIHelpers"
import { LogModal } from "./LogModal"
import { useToast } from "./Toast"
import { openMenu, copyText } from "./ContextMenu"
import { Toolbar, SearchBox } from "./Toolbar"
import { Tabs } from "./Tabs"
import { TabPanels } from "./TabPanels"
import { ImagesTab, VolumesTab, NetworksTab } from "./DockerResources"

const TerminalModal = lazy(() => import("./TerminalModal").then((m) => ({ default: m.TerminalModal })))

const DOCKER_TABS = [
  { key: "containers", label: "Containers" },
  { key: "images", label: "Images" },
  { key: "volumes", label: "Volumes" },
  { key: "networks", label: "Networks" },
]

const isOnline = (s) => s.online || s.status === "online" || s.state === "running"

export function Containers({ services = [], onRefresh, isAdmin = false }) {
  const toast = useToast()
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState({})
  const [logs, setLogs] = useState(null)
  const [shell, setShell] = useState(null)
  const [tab, setTab] = useState("containers")

  const list = services
    .filter((s) => !s.isCustom)
    .filter((s) => `${s.name} ${s.image || ""} ${s.stack || ""}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (a.stack || "").localeCompare(b.stack || "") || (a.name || "").localeCompare(b.name || ""))

  const act = async (s, action) => {
    setBusy((b) => ({ ...b, [s.id]: action }))
    try {
      const res = await authFetch(`/api/containers/${encodeURIComponent(s.id)}/${action}`, { method: "POST" })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error || j.message || "Action failed")
      }
      if (onRefresh) await onRefresh()
    } catch (err) {
      toast.error(`${s.name}: ${err.message}`)
    } finally {
      setBusy((b) => ({ ...b, [s.id]: null }))
    }
  }

  const containerItems = (s, online, url, working) => [
    { header: s.name },
    url && { label: "Open", icon: ExternalLink, onClick: () => window.open(url, "_blank", "noopener") },
    { label: "Live logs", icon: ScrollText, disabled: !isAdmin, onClick: () => setLogs(s) },
    { label: "Terminal", icon: SquareTerminal, disabled: !isAdmin || !online, onClick: () => setShell(s) },
    { divider: true },
    { label: online ? "Stop" : "Start", icon: online ? Square : Play, danger: online, disabled: !isAdmin || !!working, onClick: () => act(s, online ? "stop" : "start") },
    { label: "Restart", icon: RotateCw, disabled: !isAdmin || !!working, onClick: () => act(s, "restart") },
    { divider: true },
    { label: "Copy name", icon: Copy, onClick: () => copyText(s.name) },
    s.image && { label: "Copy image", icon: Copy, onClick: () => copyText(s.image) },
  ]

  const btn = "flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-secondary/40 text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"

  return (
    <div className="space-y-5 p-4 sm:p-6 md:p-8">
      <Toolbar title="Containers" count={tab === "containers" ? list.length : undefined}>
        {tab === "containers" && <SearchBox value={query} onChange={setQuery} placeholder="Search containers…" />}
      </Toolbar>
      {isAdmin && <Tabs tabs={DOCKER_TABS} value={tab} onChange={setTab} />}

      <TabPanels keys={isAdmin ? DOCKER_TABS.map((t) => t.key) : ["containers"]} value={isAdmin ? tab : "containers"} onChange={setTab} render={(k) => k === "images" ? <ImagesTab /> : k === "volumes" ? <VolumesTab /> : k === "networks" ? <NetworksTab /> : (
      <div className={`divide-y divide-border overflow-hidden rounded-2xl ${glass}`}>
        {list.map((s) => {
          const online = isOnline(s)
          const url = getLaunchUrl(s)
          const working = busy[s.id]
          return (
            <div key={s.id} onContextMenu={(ev) => openMenu(ev, containerItems(s, online, url, working))} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary/70 ring-1 ring-white/5">
                  <ServiceIcon service={s} className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{s.name}</span>
                    <StatusDot online={online} />
                    {s.stack && s.stack !== "standalone" && <span className="rounded-full border border-border px-2 text-[10px] text-muted-foreground">{s.stack}</span>}
                  </div>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">{s.image}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {url && (
                  <a href={url} target="_blank" rel="noreferrer" className={btn} title="Open"><ExternalLink className="h-4 w-4" /></a>
                )}
                <button className={btn} disabled={!isAdmin} onClick={() => setLogs(s)} title="Live logs"><ScrollText className="h-4 w-4" /></button>
                <button className={btn} disabled={!isAdmin || !online} onClick={() => setShell(s)} title="Terminal"><SquareTerminal className="h-4 w-4" /></button>
                <button className={btn} disabled={!isAdmin || !!working} onClick={() => act(s, online ? "stop" : "start")} title={online ? "Stop" : "Start"}>
                  {working === "stop" || working === "start" ? <Loader2 className="h-4 w-4 animate-spin" /> : online ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                </button>
                <button className={btn} disabled={!isAdmin || !!working} onClick={() => act(s, "restart")} title="Restart">
                  {working === "restart" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCw className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )
        })}
        {list.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No containers found.</p>}
      </div>
      )} />

      {logs && <LogModal container={logs} onClose={() => setLogs(null)} />}
      {shell && (
        <Suspense fallback={null}>
          <TerminalModal container={shell} onClose={() => setShell(null)} />
        </Suspense>
      )}
    </div>
  )
}

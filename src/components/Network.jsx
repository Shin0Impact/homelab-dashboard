import { useSelector } from "react-redux"
import React, { useEffect, useState, useCallback } from "react"
import { RefreshCw, Smartphone, Monitor, Server, Globe } from "lucide-react"
import { authFetch } from "../lib/api"
import { StatusDot } from "./UIHelpers"
import { LanTab } from "./network/LanTab"
import { Tabs } from "./Tabs"
import { TabPanels } from "./TabPanels"

const OS_ICON = { android: Smartphone, ios: Smartphone, windows: Monitor, macos: Monitor, linux: Server }
const ago = (t) => {
  if (!t) return "unknown"
  const m = Math.round((Date.now() - t) / 60000)
  if (m < 60) return `${Math.max(1, m)} min ago`
  if (m < 2880) return `${Math.round(m / 60)} h ago`
  return `${Math.round(m / 1440)} days ago`
}

function TailscaleTab() {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setBusy(true)
    try {
      const res = await authFetch("/api/tailscale/devices")
      if (res.ok) setData(await res.json())
    } finally {
      setBusy(false)
    }
  }, [])
  useEffect(() => {
    load()
    const t = setInterval(load, 15000)
    return () => clearInterval(t)
  }, [load])

  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>
  const online = data.devices.filter((d) => d.online).length
  const stale = data.devices.filter((d) => d.stale)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{data.tailnet || "Tailscale"}</h2>
          <p className="text-sm text-muted-foreground">
            {data.connected ? `${online} of ${data.devices.length} devices online` : data.error || `Not connected (${data.state})`}
            {data.magicDns ? `. Names end in .${data.magicDns}` : ""}
          </p>
        </div>
        <button onClick={load} disabled={busy} aria-label="Refresh" className="rounded-lg border border-border p-2 hover:bg-secondary disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /></button>
      </div>

      {data.health.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-chart-4/40 bg-chart-4/10 p-3 text-sm">
          {data.health.map((h, i) => <li key={i}>{h}</li>)}
        </ul>
      )}

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        {data.devices.map((d) => {
          const Icon = OS_ICON[d.os.toLowerCase()] || Globe
          return (
            <div key={d.dns || d.name} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-3 last:border-0">
              <Icon className="h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{d.name}{d.isSelf && <span className="ml-2 text-xs font-normal text-muted-foreground">this server</span>}</p>
                <p className="truncate font-mono text-xs text-muted-foreground">{d.ip}{d.os ? `, ${d.os}` : ""}{d.tags.length ? `, ${d.tags.join(" ")}` : ""}</p>
              </div>
              {d.canBeExitNode && <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">{d.usingAsExitNode ? "exit node (in use)" : "can be exit node"}</span>}
              <span className="flex items-center gap-2 text-sm text-muted-foreground"><StatusDot online={d.online} />{d.online ? (d.direct ? "online, direct" : d.relay ? `online, relay ${d.relay}` : "online") : `last seen ${ago(d.lastSeen)}`}</span>
            </div>
          )
        })}
        {data.devices.length === 0 && <p className="p-6 text-sm text-muted-foreground">No devices found.</p>}
      </section>

      {stale.length > 0 && (
        <p className="rounded-xl border border-border p-3 text-sm text-muted-foreground">
          {stale.length} device{stale.length > 1 ? "s haven't" : " hasn't"} been seen for over 30 days: {stale.map((d) => d.name).join(", ")}. Remove old ones in the Tailscale admin console (Machines), since devices can only be deleted there.
        </p>
      )}
    </div>
  )
}

const TABS = [{ key: "tailscale", label: "Tailscale" }, { key: "lan", label: "Local network" }]

export function Network() {
  const [tab, setTab] = useState("tailscale")
  const lanOn = useSelector((s) => s.settings.features?.lan === true)
  const tabs = lanOn ? TABS : TABS.slice(0, 1)
  return (
    <div className="w-full space-y-5 p-4 sm:p-6 md:p-8">
      {lanOn && <Tabs tabs={tabs} value={tab} onChange={setTab} />}
      <TabPanels keys={tabs.map((t) => t.key)} value={lanOn ? tab : "tailscale"} onChange={setTab} render={(k) => (k === "lan" ? <LanTab /> : <TailscaleTab />)} />
    </div>
  )
}

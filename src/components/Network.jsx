import { useSelector } from "react-redux"
import React, { useEffect, useState, useCallback } from "react"
import { RefreshCw, Smartphone, Monitor, Server, Globe, Copy } from "lucide-react"
import { authFetch } from "../lib/api"
import { StatusDot } from "./UIHelpers"
import { copyText } from "./ContextMenu"
import { useToast } from "./Toast"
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

const INSTALL = "curl -fsSL https://tailscale.com/install.sh | sh"
const REINSTALL = "curl -fsSL https://raw.githubusercontent.com/Shin0Impact/homelab-dashboard/revamp/install.sh | sudo RECONFIGURE=1 bash"

function Cmd({ text }) {
  const toast = useToast()
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2">
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs">{text}</code>
      <button onClick={() => copyText(text).then(() => toast.success("Copied"))} aria-label="Copy command" className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:text-foreground"><Copy className="h-3.5 w-3.5" /></button>
    </div>
  )
}

// Shown when the dashboard cannot see Tailscale: not installed, not mounted, or not signed in.
function TailscaleSetup({ state, onCheck, busy }) {
  const installed = state !== "Unavailable"
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div>
        <h3 className="font-semibold">{installed ? "Sign this server in to Tailscale" : "Reach this server from anywhere"}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Tailscale gives your devices a private network, so you can open the dashboard from your phone away from home without opening any port on your router.
        </p>
      </div>
      <ol className="space-y-3 text-sm">
        {!installed && (
          <li className="space-y-1.5">
            <p>1. On the server, install Tailscale.</p>
            <Cmd text={INSTALL} />
          </li>
        )}
        <li className="space-y-1.5">
          <p>{installed ? "1" : "2"}. Sign in. It prints a link to open in your browser.</p>
          <Cmd text="sudo tailscale up" />
        </li>
        <li className="space-y-1.5">
          <p>{installed ? "2" : "3"}. {installed ? "If this page still says unavailable, run" : "Run"} the installer again so the dashboard can read Tailscale.</p>
          <Cmd text={REINSTALL} />
        </li>
        <li>{installed ? "3" : "4"}. Install Tailscale on your phone and PC and sign in with the same account.</li>
      </ol>
      <button onClick={onCheck} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-50">
        <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /> Check again
      </button>
    </section>
  )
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
  if (!data.connected && data.devices.length === 0) return <TailscaleSetup state={data.state} onCheck={load} busy={busy} />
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

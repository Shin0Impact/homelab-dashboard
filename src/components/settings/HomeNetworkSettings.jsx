import React, { useState } from "react"
import { Home, RefreshCw } from "lucide-react"
import { useHomeNetwork, setConfig, detect } from "../../lib/homeNetwork"
import { cleanHost } from "../../lib/homeNetworkCore"

const glass = "border border-border bg-card"
const input = "w-full rounded-lg border border-border bg-input/40 px-3 py-2 font-mono text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/20"

export function HomeNetworkSettings() {
  const net = useHomeNetwork()
  const [home, setHome] = useState(net.home)
  const [away, setAway] = useState(net.away)
  const [busy, setBusy] = useState(false)

  const save = () => setConfig({ home: cleanHost(home), away: cleanHost(away) })
  const dirty = cleanHost(home) !== net.home || cleanHost(away) !== net.away
  const ready = !!net.home

  const status = !net.enabled ? "Off" : !ready ? "Enter your home address" : net.note ? (net.where === "away" ? "Using the away address" : "Using this page's address") : net.where === "home" ? "At home" : net.where === "away" ? "Away from home" : "Checking…"
  const recheck = async () => { setBusy(true); await detect(); setBusy(false) }

  return (
    <div className={`rounded-2xl p-6 ${glass}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold"><Home className="h-4 w-4 text-primary" /> Home network</h2>
          <p className="mt-1 text-sm text-muted-foreground">Open your apps through the home address when you're at home, and through the away address when you're not.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={net.enabled}
          aria-label="Switch links automatically"
          onClick={() => setConfig({ enabled: !net.enabled })}
          className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${net.enabled ? "border-primary bg-primary" : "border-border bg-secondary"}`}
        >
          <span className="absolute top-0.5 rounded-full bg-background transition-all" style={{ height: 18, width: 18, left: net.enabled ? 22 : 2 }} />
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-medium text-muted-foreground">
          Home address
          <input className={`${input} mt-1`} placeholder="192.168.1.10" value={home} onChange={(e) => setHome(e.target.value)} onBlur={save} />
        </label>
        <label className="block text-xs font-medium text-muted-foreground">
          Away address
          <input className={`${input} mt-1`} placeholder="server.your-tailnet.ts.net" value={away} onChange={(e) => setAway(e.target.value)} onBlur={save} />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${net.enabled && net.where === "home" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500" : "border-border bg-secondary/60 text-muted-foreground"}`}>{status}</span>
        {net.enabled && ready && (
          <button onClick={recheck} className="flex items-center gap-1.5 rounded-lg border border-border bg-secondary/40 px-2.5 py-1 text-xs font-semibold hover:bg-secondary/70">
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> Check now
          </button>
        )}
        {dirty && <button onClick={save} className="rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground">Save</button>}
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        Web pages can't read the Wi-Fi name, so "at home" means the home address answers from this device. Turn this off any time and links go back to using the address you opened the dashboard on. The setting is stored on this device only.
      </p>
      {net.enabled && net.note && <p className="mt-2 text-xs text-amber-500">{net.note}</p>}
    </div>
  )
}

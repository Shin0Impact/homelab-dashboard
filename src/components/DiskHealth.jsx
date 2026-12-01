import React, { useEffect, useState } from "react"
import { HardDrive, RefreshCw } from "lucide-react"
import { authFetch } from "../lib/api"
import { StatusDot } from "./UIHelpers"

const LABEL = { healthy: "Healthy", warning: "Needs attention", failing: "Failing", unknown: "Unknown" }
const TONE = { healthy: "text-chart-2", warning: "text-chart-4", failing: "text-destructive", unknown: "text-muted-foreground" }

export function DiskHealth({ isAdmin }) {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = async (refresh = false) => {
    setBusy(true)
    try {
      const res = await authFetch(`/api/disks/health${refresh ? "?refresh=1" : ""}`)
      if (res.ok) setState(await res.json())
    } catch {
      /* leave as is */
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => { if (isAdmin) load() }, [isAdmin])

  if (!isAdmin || !state) return null

  return (
    <section className="rounded-xl border border-border bg-card p-4" aria-label="Disk health">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-semibold"><HardDrive className="h-4 w-4 text-primary" /> Disk health</h3>
        <button onClick={() => load(true)} disabled={busy} aria-label="Check again" title="Check again" className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
        </button>
      </div>
      {!state.available ? (
        <p className="text-sm text-muted-foreground">{state.reason} See the SMART lines in deploy/compose.yaml.</p>
      ) : (
        <ul className="divide-y divide-border">
          {state.disks.map((d) => (
            <li key={d.device} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
              <StatusDot online={d.status === "healthy"} />
              <span className="min-w-0 flex-1 truncate font-medium">{d.model} <span className="font-normal text-muted-foreground">{d.device}</span></span>
              <span className={TONE[d.status]}>{LABEL[d.status]}</span>
              {d.tempC !== null && d.tempC !== undefined && <span className="num text-muted-foreground">{d.tempC}°C</span>}
              {d.powerOnHours != null && <span className="num text-muted-foreground">Powered on {Math.round(d.powerOnHours / 24).toLocaleString()} days</span>}
              {d.warnings?.length > 0 && <p className="basis-full pl-5 text-xs text-muted-foreground">{d.warnings.join(". ")}.</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

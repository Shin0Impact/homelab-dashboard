import React, { useEffect, useRef, useState } from "react"
import { useSelector } from "react-redux"
import { Battery, BatteryCharging, BatteryLow, PlugZap } from "lucide-react"
import { authFetch } from "../../lib/api"
import { useToast } from "../Toast"

const TONE = {
  online: { chip: "bg-chart-2/15 text-chart-2", border: "border-border", bar: "bg-chart-2" },
  battery: { chip: "bg-amber-500/15 text-amber-400", border: "border-amber-500/50", bar: "bg-amber-400" },
  low: { chip: "bg-destructive/15 text-destructive", border: "border-destructive/50", bar: "bg-destructive" },
  unknown: { chip: "bg-secondary text-muted-foreground", border: "border-border", bar: "bg-muted-foreground" },
}

function Stat({ label, value, unit }) {
  return (
    <div className="min-w-0">
      <dd className="text-lg font-semibold tabular-nums">
        {value === null ? <span className="text-muted-foreground">n/a</span> : <>{Math.round(value)}<span className="text-sm font-normal text-muted-foreground">{unit}</span></>}
      </dd>
      <dt className="text-xs text-muted-foreground">{label}</dt>
    </div>
  )
}

// Battery, load and power state of a UPS, read from a NUT server on this machine.
// Shows nothing unless an admin turned UPS status on in Settings.
export function PowerCard({ isAdmin }) {
  const on = useSelector((s) => s.settings.features?.ups) === true
  const toast = useToast()
  const [r, setR] = useState(null)
  const last = useRef(null)

  useEffect(() => {
    if (!isAdmin || !on) return
    let live = true
    const load = async () => {
      try {
        const res = await authFetch("/api/ups")
        if (!res.ok) return
        const d = await res.json()
        if (!live) return
        setR(d)
        const s = d.reachable ? d.state : null
        if (last.current === "online" && (s === "battery" || s === "low")) {
          toast.error(s === "low" ? "UPS battery is low" : "Power is out, running on battery")
        }
        if (s) last.current = s
      } catch { /* keep the last answer */ }
    }
    load()
    const t = setInterval(load, 15000)
    return () => { live = false; clearInterval(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, on])

  if (!isAdmin || !on || !r) return null

  if (!r.reachable) {
    return (
      <section role="status" className="rounded-xl border border-border bg-card p-4" aria-label="UPS">
        <p className="flex items-center gap-2 font-medium"><PlugZap className="h-4 w-4 text-muted-foreground" /> UPS not reachable</p>
        <p className="mt-1 text-sm text-muted-foreground">{r.reason} Check that NUT is running on this server.</p>
      </section>
    )
  }

  const t = TONE[r.state] || TONE.unknown
  const Icon = r.state === "low" ? BatteryLow : r.charging ? BatteryCharging : Battery

  return (
    <section role={r.state === "low" ? "alert" : "status"} aria-label="UPS" className={`rounded-xl border bg-card p-4 ${t.border}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 font-medium">
          <Icon className="h-4 w-4 shrink-0" /> UPS
          {r.model ? <span className="truncate text-sm font-normal text-muted-foreground">{r.model}</span> : null}
        </p>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${t.chip}`}>{r.label}</span>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-3">
        <Stat label="Battery" value={r.battery} unit="%" />
        <Stat label="Load" value={r.load} unit="%" />
        <Stat label="Input" value={r.inputVoltage} unit=" V" />
      </dl>
      {r.battery !== null ? (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
          <div className={`h-full rounded-full ${t.bar}`} style={{ width: `${Math.max(0, Math.min(100, r.battery))}%` }} />
        </div>
      ) : null}
      {r.replaceBattery ? <p className="mt-2 text-xs text-amber-400">The UPS says its battery needs replacing.</p> : null}
    </section>
  )
}

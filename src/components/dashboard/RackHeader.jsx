import React, { useEffect } from "react"
import { useSelector, useDispatch } from "react-redux"
import { setServicesTelemetry } from "../../store/telemetrySlice"
import { authFetch } from "../../lib/api"
import { StatusDot } from "../UIHelpers"

const SEGMENTS = 20

// Segmented level meter. Lit segments turn amber then red as the level climbs.
function Meter({ label, level, readout, detail }) {
  const lit = Math.round((Math.min(100, Math.max(0, level)) / 100) * SEGMENTS)
  const tone = level > 85 ? "bg-destructive" : level > 70 ? "bg-chart-4" : "bg-chart-2"
  return (
    <div className="min-w-0 border-b border-border p-3 sm:border-b-0 sm:border-r last:border-r-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm text-muted-foreground">{label}</span>
        <span className="num text-2xl font-semibold leading-none">{readout}</span>
      </div>
      <div className="mt-2 flex gap-[2px]" role="meter" aria-label={label} aria-valuenow={Math.round(level)} aria-valuemin={0} aria-valuemax={100}>
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <span key={i} className={`h-3 flex-1 rounded-[1px] ${i < lit ? tone : "bg-secondary"}`} />
        ))}
      </div>
      <p className="mt-1.5 truncate text-xs text-muted-foreground">{detail}</p>
    </div>
  )
}

const fmtRate = (kbs) => (kbs >= 1024 ? `${(kbs / 1024).toFixed(1)} MB/s` : `${Math.round(kbs)} KB/s`)

export function RackHeader({ totalContainers, onlineCount, storage, tailscale }) {
  const dispatch = useDispatch()
  const { cpuHistory, netHistory, ramData, totalRam } = useSelector((s) => s.telemetry)
  const activity = useSelector((s) => s.telemetry.servicesTelemetry)

  useEffect(() => {
    const load = async () => {
      try {
        const res = await authFetch("/api/services-telemetry")
        if (res.ok) dispatch(setServicesTelemetry(await res.json()))
      } catch {
        /* keep cached values */
      }
    }
    load()
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [dispatch])

  const cpu = cpuHistory.at(-1)?.cpu ?? 0
  const used = ramData.find((r) => r.name === "Used RAM")?.value ?? 0
  const total = Number(totalRam) || 0
  const ramPct = total ? (used / total) * 100 : 0

  const net = netHistory.at(-1) || { down: 0, up: 0 }
  const peak = Math.max(1024, ...netHistory.map((n) => Math.max(n.down, n.up)))

  const drives = storage?.drives || []
  const rows = Object.entries(activity || {}).filter(([, d]) => d)

  return (
    <section className="space-y-3" aria-label="Server status">
      <div className="grid grid-cols-1 border border-border bg-card sm:grid-cols-2 lg:grid-cols-4">
        <Meter label="Processor" level={cpu} readout={`${cpu}%`} detail="all cores" />
        <Meter label="Memory" level={ramPct} readout={`${used.toFixed(1)} GB`} detail={`of ${total || "…"} GB, cache not counted`} />
        <Meter label="Network in" level={(net.down / peak) * 100} readout={fmtRate(net.down)} detail={`out ${fmtRate(net.up)}`} />
        {drives.slice(0, 1).map((d) => (
          <Meter key={d.mount} label={d.mount} level={d.percentage} readout={`${d.percentage}%`} detail={`${d.usedFormatted} of ${d.totalFormatted}`} />
        ))}
        {drives.length === 0 && <Meter label="Storage" level={0} readout="…" detail={storage?.loading ? "Checking" : "No disks configured"} />}
      </div>

      {drives.length > 1 && (
        <div className="grid grid-cols-1 border border-border bg-card sm:grid-cols-2 lg:grid-cols-4">
          {drives.slice(1).map((d) => (
            <Meter key={d.mount} label={d.mount} level={d.percentage} readout={`${d.percentage}%`} detail={`${d.usedFormatted} of ${d.totalFormatted}`} />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-muted-foreground">
        <span className="flex items-center gap-2"><StatusDot online={onlineCount > 0} /><span className="num text-base text-foreground">{onlineCount}</span> of {totalContainers} containers running</span>
        <span className="flex items-center gap-2"><StatusDot online={tailscale.connected} />{tailscale.loading ? "Tailscale: checking" : tailscale.connected ? `Tailscale: ${tailscale.devicesCount} devices online` : "Tailscale: not connected"}</span>
      </div>

      {rows.length > 0 && (
        <ul className="divide-y divide-border border border-border bg-card text-sm">
          {rows.map(([key, d]) => (
            <li key={key} className="flex items-center gap-3 px-3 py-2">
              <StatusDot online={d.status === "online"} />
              <span className="w-44 shrink-0 truncate font-medium">{d.label}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground" title={d.detail}>{d.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

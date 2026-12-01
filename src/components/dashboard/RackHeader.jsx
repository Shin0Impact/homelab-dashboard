import React, { useEffect } from "react"
import { useSelector, useDispatch } from "react-redux"
import { setServicesTelemetry } from "../../store/telemetrySlice"
import { authFetch } from "../../lib/api"
import { StatusDot } from "../UIHelpers"
import { useRateUnit, setRateUnit, fmtRate, UNIT_LABEL } from "../../lib/rate"

function greeting() {
  const h = new Date().getHours()
  if (h < 5) return "Still up?"
  if (h < 12) return "Good morning"
  if (h < 18) return "Good afternoon"
  return "Good evening"
}

function Meter({ pct }) {
  const tone = pct > 85 ? "bg-destructive" : pct > 70 ? "bg-chart-4" : "bg-primary"
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
      <div className={`h-full rounded-full transition-[width] duration-700 ${tone}`} style={{ width: `${Math.min(100, Math.max(2, pct))}%` }} />
    </div>
  )
}

function Row({ label, value, pct, note }) {
  return (
    <li>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="num text-sm font-medium">{value}</span>
      </div>
      {pct !== undefined && <div className="mt-1.5"><Meter pct={pct} /></div>}
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </li>
  )
}

// Download and upload side by side. Tapping the speeds switches between Mbps and MB/s.
function NetRow({ net }) {
  const unit = useRateUnit()
  return (
    <li>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted-foreground">Network</span>
        <button type="button" onClick={() => setRateUnit(unit === "mbps" ? "mbs" : "mbps")} title={`Show in ${UNIT_LABEL[unit === "mbps" ? "mbs" : "mbps"]}`} className="text-xs text-muted-foreground hover:text-foreground">{UNIT_LABEL[unit]}</button>
      </div>
      <div className="mt-1 grid grid-cols-2 gap-3">
        <div><p className="text-xs text-muted-foreground">Download</p><p className="num text-sm font-medium">{fmtRate(net.down, unit)}</p></div>
        <div><p className="text-xs text-muted-foreground">Upload</p><p className="num text-sm font-medium">{fmtRate(net.up, unit)}</p></div>
      </div>
    </li>
  )
}

// One card for the top right of Home: processor, memory, network and every drive.
export function QuickResources({ storage }) {
  const { cpuHistory, netHistory, ramData, totalRam } = useSelector((s) => s.telemetry)
  const cpu = cpuHistory.at(-1)?.cpu ?? 0
  const used = ramData.find((r) => r.name === "Used RAM")?.value ?? 0
  const total = Number(totalRam) || 0
  const net = netHistory.at(-1) || { down: 0, up: 0 }
  const drives = storage?.drives || []

  const compactDrives = (
    <ul className="space-y-2.5">
      {drives.map((d) => (
        <li key={d.mount} title={`${d.usedFormatted} of ${d.totalFormatted}`} className="grid grid-cols-[minmax(0,1fr)_5rem_3rem] items-center gap-3 text-sm">
          <span className="truncate text-muted-foreground">{d.mount}</span>
          <Meter pct={d.percentage} />
          <span className="num text-right font-medium">{d.percentage}%</span>
        </li>
      ))}
    </ul>
  )

  return (
    <section className="rounded-xl border border-border bg-card p-3.5 sm:grid sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-border sm:p-4" aria-label="Server resources">
      {/* Phone: two short gauges side by side, one line for the network, one line per drive. */}
      <div className="space-y-3 sm:hidden">
        <ul className="grid grid-cols-2 gap-4">
          <Row label="Processor" value={`${cpu}%`} pct={cpu} />
          <Row label="Memory" value={`${used.toFixed(1)} GB`} pct={total ? (used / total) * 100 : 0} />
        </ul>
        <ul><NetRow net={net} /></ul>
        {drives.length > 0 && <div className="border-t border-border pt-3">{compactDrives}</div>}
      </div>

      <ul className="hidden space-y-3 sm:block sm:pr-5">
        <Row label="Processor" value={`${cpu}%`} pct={cpu} />
        <Row label="Memory" value={`${used.toFixed(1)} of ${total || "…"} GB`} pct={total ? (used / total) * 100 : 0} />
        <NetRow net={net} />
      </ul>
      <div className="hidden sm:block sm:pl-5">
        {drives.length <= 2 ? (
          <ul className="space-y-3">
            {drives.map((d) => (
              <Row key={d.mount} label={d.mount} value={`${d.percentage}% full`} pct={d.percentage} note={`${d.usedFormatted} of ${d.totalFormatted}`} />
            ))}
          </ul>
        ) : (
          <div className="max-h-44 overflow-y-auto">{compactDrives}</div>
        )}
      </div>
    </section>
  )
}

// What each service reports right now (Frigate detections, download queues, etc.).
export function ServiceActivity() {
  const dispatch = useDispatch()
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

  const rows = Object.entries(activity || {}).filter(([, d]) => d)
  if (!rows.length) return null
  return (
    <section className="space-y-3" aria-label="Service activity">
      <h2 className="text-lg font-semibold">Activity</h2>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card text-sm">
        {rows.map(([key, d]) => (
          <li key={key} className="flex items-center gap-3 px-4 py-2.5">
            <StatusDot online={d.status === "online"} />
            <span className="w-28 shrink-0 truncate font-medium sm:w-40">{d.label}</span>
            <span className="min-w-0 flex-1 truncate text-muted-foreground" title={d.detail}>{d.detail}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function HomeGreeting({ totalContainers, onlineCount, tailscale }) {
  const stopped = totalContainers - onlineCount
  return (
    <div>
      <h2 className="text-2xl font-semibold sm:text-3xl">{greeting()}</h2>
      <p className="mt-1 text-muted-foreground">
        {totalContainers === 0
          ? "No containers found yet."
          : stopped === 0
            ? `All ${totalContainers} containers are running.`
            : `${onlineCount} of ${totalContainers} containers are running, ${stopped} stopped.`}{" "}
        {tailscale.loading ? "" : tailscale.connected ? `Tailscale is connected with ${tailscale.devicesCount} devices online.` : "Tailscale is not connected."}
      </p>
    </div>
  )
}

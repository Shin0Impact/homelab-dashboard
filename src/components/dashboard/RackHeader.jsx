import React, { useEffect } from "react"
import { useSelector, useDispatch } from "react-redux"
import { setServicesTelemetry } from "../../store/telemetrySlice"
import { authFetch } from "../../lib/api"
import { StatusDot } from "../UIHelpers"

function greeting() {
  const h = new Date().getHours()
  if (h < 5) return "Still up?"
  if (h < 12) return "Good morning"
  if (h < 18) return "Good afternoon"
  return "Good evening"
}

const fmtRate = (kbs) => (kbs >= 1024 ? `${(kbs / 1024).toFixed(1)} MB/s` : `${Math.round(kbs)} KB/s`)

function Bar({ pct }) {
  const tone = pct > 85 ? "bg-destructive" : pct > 70 ? "bg-chart-4" : "bg-primary"
  return (
    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary">
      <div className={`h-full rounded-full transition-[width] duration-700 ${tone}`} style={{ width: `${Math.min(100, Math.max(2, pct))}%` }} />
    </div>
  )
}

function Stat({ label, value, note, pct }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold num">{value}</p>
      {pct !== undefined && <Bar pct={pct} />}
      <p className="mt-2 truncate text-xs text-muted-foreground">{note}</p>
    </div>
  )
}

export function ServerStatus({ storage }) {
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
  const drives = storage?.drives || []
  const rows = Object.entries(activity || {}).filter(([, d]) => d)

  return (
    <section className="space-y-5" aria-label="Server status">
      <h2 className="text-lg font-semibold">Server</h2>

      <div className="grid grid-cols-1 gap-3 min-[520px]:grid-cols-2 lg:grid-cols-4">
        <Stat label="Processor" value={`${cpu}%`} pct={cpu} note="Across all cores" />
        <Stat label="Memory" value={`${used.toFixed(1)} of ${total || "…"} GB`} pct={ramPct} note="Cache is not counted" />
        <Stat label="Network" value={`${fmtRate(net.down)} down`} note={`${fmtRate(net.up)} up`} />
        {drives.slice(0, 1).map((d) => (
          <Stat key={d.mount} label={`Disk ${d.mount}`} value={`${d.percentage}% full`} pct={d.percentage} note={`${d.usedFormatted} of ${d.totalFormatted}`} />
        ))}
      </div>

      {drives.length > 1 && (
        <div className="grid grid-cols-1 gap-3 min-[520px]:grid-cols-2 lg:grid-cols-4">
          {drives.slice(1).map((d) => (
            <Stat key={d.mount} label={`Disk ${d.mount}`} value={`${d.percentage}% full`} pct={d.percentage} note={`${d.usedFormatted} of ${d.totalFormatted}`} />
          ))}
        </div>
      )}

      {rows.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card text-sm">
          {rows.map(([key, d]) => (
            <li key={key} className="flex items-center gap-3 px-4 py-2.5">
              <StatusDot online={d.status === "online"} />
              <span className="w-40 shrink-0 truncate font-medium">{d.label}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground" title={d.detail}>{d.detail}</span>
            </li>
          ))}
        </ul>
      )}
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

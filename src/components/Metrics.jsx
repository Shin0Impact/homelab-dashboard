import React, { useState, useEffect } from "react"
import { useSelector, useDispatch } from "react-redux"
import { setTelemetryError, updateTelemetryData } from "../store/telemetrySlice"
import { Cpu, MemoryStick, Network } from "lucide-react"
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { authFetch } from "../lib/api"
import { DiskHealth } from "./DiskHealth"
import { ProcessTable } from "./metrics/ProcessTable"
import { CHART_COLORS, PIE_COLORS, tooltipStyle } from "./metrics/constants"
import { ChartCard, UnitToggle } from "./metrics/shared"
import { useRateUnit, toRate, UNIT_LABEL } from "../lib/rate"

export function Metrics({ isAdmin = true }) {
  const dispatch = useDispatch()
  
  const { cpuHistory, netHistory, ramData, totalRam, processes, errorMsg } =
    useSelector((state) => state.telemetry)


  const fetchMetrics = async () => {
    try {
      const res = await authFetch("/api/telemetry")
      if (!res.ok) throw new Error("Telemetry request failed")
      const data = await res.json()
      dispatch(updateTelemetryData(data))
    } catch (err) {
      dispatch(setTelemetryError("Telemetry endpoint unreachable."))
    }
  }

  // Per-container stats come from their own endpoint because they cost one
  // Docker stats call per container, so they are only polled on this page.
  const fetchProcesses = async () => {
    try {
      const res = await authFetch("/api/telemetry/processes")
      if (!res.ok) return
      const data = await res.json()
      dispatch(updateTelemetryData({ processes: data.processes }))
    } catch (err) {
      // Non-fatal, the process table just keeps its last known values.
    }
  }

  const unit = useRateUnit()
  const rounded = (kbs) => Math.round(toRate(kbs, unit) * 100) / 100
  const netRate = netHistory.map((p) => ({ t: p.t, down: rounded(p.down), up: rounded(p.up) }))
  const netNow = netRate[netRate.length - 1] || { down: 0, up: 0 }
  const netPeak = { down: Math.max(0, ...netRate.map((p) => p.down)), up: Math.max(0, ...netRate.map((p) => p.up)) }
  const fmtNet = (n) => `${n >= 100 ? Math.round(n) : n.toFixed(1)} ${UNIT_LABEL[unit]}`

  // Per-container network rates come from the same stats endpoint as before.
  const [netByName, setNetByName] = useState({})
  useEffect(() => {
    if (!isAdmin) return
    let live = true
    const load = async () => {
      try {
        const res = await authFetch("/api/containers-stats")
        if (res.ok && live) setNetByName(Object.fromEntries((await res.json()).map((r) => [r.name, r])))
      } catch { /* keep last */ }
    }
    load()
    const t = setInterval(load, 5000)
    return () => { live = false; clearInterval(t) }
  }, [isAdmin])

  useEffect(() => {
    fetchProcesses()
    const interval = setInterval(fetchProcesses, 3000)
    return () => clearInterval(interval)
  }, [])

  const handleContainerAction = async (id, action) => {
    if (!isAdmin) return
    try {
      await authFetch(`/api/containers/${id}/${action}`, { method: "POST" })
      fetchMetrics()
      fetchProcesses()
    } catch (e) {
      console.error(e)
    }
  }

  const ramKey = ramData.map((d) => d.value).join("-")

  return (
    <div className="w-full space-y-6 p-4 sm:p-6 md:p-8">
      {errorMsg && (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-400">
          {errorMsg}
        </div>
      )}

      {/* --- TELEMETRY CHARTS --- */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard title="CPU Usage" subtitle="Live stream · %" icon={Cpu}>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={cpuHistory} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="cpuFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={CHART_COLORS.cpu} stopOpacity={0.5} />
                  <stop offset="100%" stopColor={CHART_COLORS.cpu} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="t" stroke="#8e8e93" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis domain={[0, 100]} stroke="#8e8e93" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: CHART_COLORS.cpu, strokeOpacity: 0.3 }} />
              <Area type="monotone" dataKey="cpu" stroke={CHART_COLORS.cpu} strokeWidth={2} fill="url(#cpuFill)" isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Memory Allocation" subtitle={`${totalRam} GB total · Memory breakdown`} icon={MemoryStick}>
          <div className="flex h-[220px] w-full items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart key={ramKey}>
                <Pie
                  data={ramData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={4}
                  dataKey="value"
                  isAnimationActive={false}
                >
                  {ramData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={entry.fill || PIE_COLORS[index % PIE_COLORS.length]}
                      stroke="rgba(0,0,0,0.4)"
                    />
                  ))}
                </Pie>
                <Tooltip formatter={(val) => [`${val} GB`, "Memory"]} contentStyle={tooltipStyle} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <ChartCard title="Network Throughput" subtitle={`${UNIT_LABEL[unit]} · the last minute`} icon={Network} action={<UnitToggle unit={unit} />}>
        <div className="mb-3 flex flex-wrap gap-x-8 gap-y-2">
          <div>
            <p className="num text-2xl font-semibold" style={{ color: CHART_COLORS.network }}>{fmtNet(netNow.down)}</p>
            <p className="text-xs text-muted-foreground">Download now, peak {fmtNet(netPeak.down)}. Data coming into this server.</p>
          </div>
          <div>
            <p className="num text-2xl font-semibold" style={{ color: CHART_COLORS.upload }}>{fmtNet(netNow.up)}</p>
            <p className="text-xs text-muted-foreground">Upload now, peak {fmtNet(netPeak.up)}. Streams and downloads from this server.</p>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={netRate} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis dataKey="t" stroke="#8e8e93" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#8e8e93" fontSize={11} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${v} ${UNIT_LABEL[unit]}`} />
            <Line type="monotone" dataKey="down" stroke={CHART_COLORS.network} strokeWidth={2} dot={false} name="Download" isAnimationActive={false} />
            <Line type="monotone" dataKey="up" stroke={CHART_COLORS.upload} strokeWidth={2} dot={false} name="Upload" isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
        <div className="mt-3 flex items-center gap-5 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CHART_COLORS.network }} /> Download
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CHART_COLORS.upload }} /> Upload
          </span>
        </div>
      </ChartCard>

      <ProcessTable processes={processes} netByName={netByName} isAdmin={isAdmin} onAction={handleContainerAction} onRefresh={fetchProcesses} />

      <DiskHealth isAdmin={isAdmin} />
    </div>
  )
}
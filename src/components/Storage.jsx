import React, { useCallback, useEffect, useMemo, useState } from "react"
import { HardDrive, RefreshCw, Copy, Check, Layers, ChevronDown, TriangleAlert } from "lucide-react"
import { authFetch } from "../lib/api"
import { glass, StatusDot } from "./UIHelpers"
import { copyText } from "./ContextMenu"
import { poolCommands, driveCommands, POLICIES } from "../lib/poolCommands"

const bytes = (n) => {
  if (!n) return "0 B"
  const u = ["B", "KB", "MB", "GB", "TB", "PB"]
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)))
  const v = n / 1024 ** i
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`
}
const tone = (pct) => (pct >= 90 ? "bg-destructive" : pct >= 75 ? "bg-chart-4" : "bg-primary")
const HEALTH = { healthy: "Healthy", warning: "Needs attention", failing: "Failing", unknown: "Unknown" }
const HEALTH_TONE = { healthy: "text-chart-2", warning: "text-chart-4", failing: "text-destructive", unknown: "text-muted-foreground" }

function Meter({ usage }) {
  if (!usage) return null
  return (
    <div className="min-w-0 flex-1">
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className={`h-full rounded-full ${tone(usage.percent)}`} style={{ width: `${Math.min(100, usage.percent)}%` }} />
      </div>
      <p className="num mt-1 text-[11px] text-muted-foreground">{bytes(usage.usedBytes)} used · {bytes(usage.freeBytes)} free · {usage.percent}%</p>
    </div>
  )
}

function Partition({ p }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2.5 text-sm">
      <div className="w-40 shrink-0">
        <p className="font-mono text-xs">{p.name}</p>
        <p className="text-[11px] text-muted-foreground">{bytes(p.sizeBytes)}{p.fsType ? ` · ${p.fsType}` : ""}</p>
      </div>
      {p.usage ? <Meter usage={p.usage} /> : <p className="flex-1 text-xs text-muted-foreground">{p.fsType === null && p.mounts.length === 0 ? "Not shared with the dashboard, so usage is unknown." : ""}</p>}
      <div className="flex min-w-0 basis-full flex-wrap gap-1.5 sm:basis-auto">
        {p.mounts.slice(0, 3).map((m) => <code key={m} className="truncate rounded bg-secondary px-1.5 py-0.5 text-[11px]">{m}</code>)}
        {p.pools.map((pl) => <span key={pl} className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] text-primary">in pool {pl}</span>)}
      </div>
    </li>
  )
}

function Drive({ d }) {
  const s = d.smart
  return (
    <section className={`rounded-2xl p-4 ${glass}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <HardDrive className="h-4 w-4 text-primary" />
        <h3 className="font-semibold">{d.model || d.name}</h3>
        <span className="font-mono text-xs text-muted-foreground">/dev/{d.name}</span>
        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">{d.kind}</span>
        <span className="num text-sm text-muted-foreground">{bytes(d.sizeBytes)}</span>
        {s && (
          <span className="ml-auto flex items-center gap-2 text-sm">
            <StatusDot online={s.status === "healthy"} />
            <span className={HEALTH_TONE[s.status]}>{HEALTH[s.status]}</span>
            {s.tempC != null && <span className="num text-muted-foreground">{s.tempC}°C</span>}
          </span>
        )}
      </div>
      {s?.warnings?.length > 0 && <p className="mt-1.5 text-xs text-chart-4">{s.warnings.join(". ")}.</p>}
      <ul className="mt-2 divide-y divide-border">{d.partitions.map((p) => <Partition key={p.name} p={p} />)}</ul>
    </section>
  )
}

function Pool({ pool }) {
  const full = pool.branches.filter((b) => b.usage?.percent >= 90)
  return (
    <section className={`rounded-2xl p-4 ${glass}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Layers className="h-4 w-4 text-primary" />
        <h3 className="font-semibold">Pool <code className="font-mono text-sm font-normal">{pool.path}</code></h3>
        <span className="num ml-auto text-sm text-muted-foreground">{pool.usage ? `${bytes(pool.usage.totalBytes)} total` : ""}</span>
      </div>
      {pool.usage && <div className="mt-3 flex"><Meter usage={pool.usage} /></div>}
      <ul className="mt-3 divide-y divide-border">
        {pool.branches.map((b) => (
          <li key={b.path} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2.5">
            <code className="w-48 shrink-0 truncate text-xs">{b.path}</code>
            {b.usage ? <Meter usage={b.usage} /> : <p className="flex-1 text-xs text-muted-foreground">Not shared with the dashboard, so usage is unknown.</p>}
          </li>
        ))}
      </ul>
      {full.length > 0 && <p className="mt-2 flex items-center gap-1.5 text-xs text-chart-4"><TriangleAlert className="h-3.5 w-3.5" /> {full.map((b) => b.path).join(", ")} is nearly full. New files go to the other disks while the rule allows it.</p>}
    </section>
  )
}

function Steps({ result }) {
  const [copied, setCopied] = useState(null)
  if (!result) return null
  if (result.error) return <p className="text-xs text-destructive">{result.error}</p>
  const copy = async (text, key) => { if (await copyText(text)) { setCopied(key); setTimeout(() => setCopied(null), 1500) } }
  const all = result.steps.map((s) => s.command).join("\n")
  return (
    <div className="space-y-2">
      {result.warning && <p className="flex items-start gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />{result.warning}</p>}
      <p className="text-xs text-muted-foreground">Run these on the server, over SSH. The dashboard does not run them for you.</p>
      {result.steps.map((s, i) => (
        <div key={s.title}>
          <p className="mb-1 text-[11px] font-medium text-muted-foreground">{i + 1}. {s.title}</p>
          <div className="flex items-start gap-2 rounded-lg bg-black/70 p-2.5">
            <code className="min-w-0 flex-1 whitespace-pre-wrap break-all font-mono text-[11px] text-emerald-400">{s.command}</code>
            <button onClick={() => copy(s.command, i)} aria-label="Copy" className="shrink-0 text-muted-foreground hover:text-foreground">{copied === i ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}</button>
          </div>
        </div>
      ))}
      <button onClick={() => copy(all, "all")} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">{copied === "all" ? "Copied" : "Copy all"}</button>
      {result.notes?.map((n) => <p key={n} className="text-xs text-muted-foreground">• {n}</p>)}
    </div>
  )
}

const input = "mt-1 w-full rounded-lg border border-border bg-input/40 px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-primary/30"

function PoolBuilder({ candidates }) {
  const [picked, setPicked] = useState([])
  const [extra, setExtra] = useState("")
  const [poolPath, setPoolPath] = useState("/mnt/pool")
  const [policy, setPolicy] = useState("mfs")
  const [minFree, setMinFree] = useState("50G")
  const branches = [...picked, ...extra.split(/[\s,]+/).filter(Boolean)]
  const result = useMemo(() => (branches.length ? poolCommands({ branches, poolPath, policy, minFree }) : null), [branches.join("|"), poolPath, policy, minFree]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Joins several disks into one folder. Each disk keeps its own files and stays readable on its own, so a dead disk only loses what was on it.</p>
      {candidates.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground">Disks the dashboard can see</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {candidates.map((c) => (
              <label key={c} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${picked.includes(c) ? "border-primary/40 bg-primary/10" : "border-border"}`}>
                <input type="checkbox" checked={picked.includes(c)} onChange={() => setPicked(picked.includes(c) ? picked.filter((x) => x !== c) : [...picked, c])} />
                <code>{c}</code>
              </label>
            ))}
          </div>
        </div>
      )}
      <label className="block text-xs font-medium text-muted-foreground">
        Other disk folders (the folder each disk is mounted at, separated by spaces)
        <input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="/mnt/disk2 /mnt/disk3" className={input} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-medium text-muted-foreground">Pool folder<input value={poolPath} onChange={(e) => setPoolPath(e.target.value)} className={input} /></label>
        <label className="block text-xs font-medium text-muted-foreground">Keep this much free on each disk<input value={minFree} onChange={(e) => setMinFree(e.target.value)} className={input} /></label>
      </div>
      <div>
        <p className="text-xs font-medium text-muted-foreground">Where new files go</p>
        <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
          {Object.entries(POLICIES).map(([k, v]) => (
            <button key={k} type="button" onClick={() => setPolicy(k)} className={`rounded-lg border p-2.5 text-left ${policy === k ? "border-primary/40 bg-primary/10" : "border-border"}`}>
              <p className="text-xs font-semibold">{v.label}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{v.detail}</p>
            </button>
          ))}
        </div>
      </div>
      <Steps result={result} />
    </div>
  )
}

function DriveBuilder() {
  const [device, setDevice] = useState("/dev/sdb")
  const [label, setLabel] = useState("disk2")
  const [mountPath, setMountPath] = useState("/mnt/disk2")
  const result = useMemo(() => driveCommands({ device, label, mountPath }), [device, label, mountPath])
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">For a new, empty drive. Find its name with <code>lsblk</code> first.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs font-medium text-muted-foreground">Drive<input value={device} onChange={(e) => setDevice(e.target.value)} className={input} /></label>
        <label className="block text-xs font-medium text-muted-foreground">Name<input value={label} onChange={(e) => setLabel(e.target.value)} className={input} /></label>
        <label className="block text-xs font-medium text-muted-foreground">Mount at<input value={mountPath} onChange={(e) => setMountPath(e.target.value)} className={input} /></label>
      </div>
      <Steps result={result} />
    </div>
  )
}

function Tool({ title, children }) {
  const [open, setOpen] = useState(false)
  return (
    <section className={`rounded-2xl ${glass}`}>
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between p-4 text-left font-semibold" aria-expanded={open}>
        {title}<ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="border-t border-border p-4">{children}</div>}
    </section>
  )
}

export function Storage({ isAdmin }) {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async (refresh = false) => {
    setBusy(true)
    try {
      const res = await authFetch(`/api/disks/overview${refresh ? "?refresh=1" : ""}`)
      if (res.ok) { setData(await res.json()); setFailed(false) } else setFailed(true)
    } catch { setFailed(true) } finally { setBusy(false) }
  }, [])
  useEffect(() => { if (isAdmin) load() }, [isAdmin, load])

  if (!isAdmin) return <p className="p-8 text-sm text-muted-foreground">Only admins can see the drives.</p>

  // Only whole-filesystem mounts that are not already a pool member are worth offering.
  const candidates = data ? [...new Set(data.drives.flatMap((d) => d.partitions.flatMap((p) => (p.mounts.length && !p.pools.length ? [p.mounts[0]] : []))))] : []

  return (
    <div className="space-y-4 p-4 sm:p-6 md:p-8">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Every drive on this machine, how full it is, and how healthy it is.</p>
        <button onClick={() => load(true)} disabled={busy} aria-label="Check again" title="Check again" className="rounded-lg p-2 text-muted-foreground hover:bg-secondary disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
        </button>
      </div>
      {failed && !data && <p className="text-sm text-destructive">Could not read the drives. Try again in a moment.</p>}
      {data && !data.smartAvailable && (
        <p className="rounded-xl border border-border p-3 text-xs text-muted-foreground">Health checks are off: {data.smartReason} See the SMART lines in deploy/compose.yaml. Sizes and usage still work without it.</p>
      )}
      {data?.pools.map((p) => <Pool key={p.path} pool={p} />)}
      {data?.drives.map((d) => <Drive key={d.name} d={d} />)}
      {data && data.drives.length === 0 && <p className="text-sm text-muted-foreground">No drives are visible to the dashboard.</p>}
      {data && (
        <>
          <Tool title="Pool several disks into one folder"><PoolBuilder candidates={candidates} /></Tool>
          <Tool title="Prepare a new drive"><DriveBuilder /></Tool>
        </>
      )}
    </div>
  )
}

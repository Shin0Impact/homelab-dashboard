import React, { useEffect, useState, useCallback } from "react"
import { Select } from "../Select"
import { TimeField, DateTimeField } from "../TimeField"
import { Plus, Trash2, Play, Loader2 } from "lucide-react"
import { authFetch } from "../../lib/api"
import { useToast } from "../Toast"
import { useConfirm } from "../ConfirmDialog"

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const field = "rounded-lg border border-border bg-input/40 px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone

const describeWhen = (j) => {
  const w = j.when
  if (w.kind === "daily") return `Every day at ${w.time}`
  if (w.kind === "weekly") return `${w.days.map((d) => DAYS[d]).join(", ")} at ${w.time}`
  if (w.kind === "interval") return `Every ${w.everyHours} hour${w.everyHours === 1 ? "" : "s"}`
  return `Once, ${new Date(w.at).toLocaleString()}`
}
const describeWhat = (j, actions) => (j.action === "container" ? `${j.param[0].toUpperCase()}${j.param.slice(1)} container ${j.target}` : j.action === "stack" ? `Update stack ${j.target}` : actions[j.action]?.label || j.action)

const blank = { action: "backup", name: "", target: "", param: "restart", kind: "daily", time: "04:00", days: [1], everyHours: 24, at: "" }

export function SchedulesTab() {
  const toast = useToast()
  const askConfirm = useConfirm()
  const [data, setData] = useState(null)
  const [containers, setContainers] = useState([])
  const [stacks, setStacks] = useState([])
  const [form, setForm] = useState(null)

  const load = useCallback(async () => {
    const res = await authFetch("/api/schedules")
    if (res.ok) setData(await res.json())
  }, [])
  useEffect(() => {
    load()
    authFetch("/api/containers").then((r) => (r.ok ? r.json() : [])).then((l) => setContainers((l || []).map((c) => c.containerName).filter(Boolean).sort())).catch(() => {})
    authFetch("/api/stacks").then((r) => (r.ok ? r.json() : [])).then((l) => setStacks((l?.stacks || l || []).filter((s) => !s.isSelf).map((s) => s.name).sort())).catch(() => {})
  }, [load])

  const save = async () => {
    const when = form.kind === "daily" ? { kind: "daily", time: form.time }
      : form.kind === "weekly" ? { kind: "weekly", time: form.time, days: form.days }
      : form.kind === "interval" ? { kind: "interval", everyHours: Number(form.everyHours) }
      : { kind: "once", at: form.at ? new Date(form.at).toISOString() : "" }
    const body = { action: form.action, name: form.name, target: form.target, param: form.param, tz, when }
    const res = await authFetch("/api/schedules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) return toast.error(j.message || "Could not save")
    setForm(null)
    load()
  }

  const toggle = async (job) => {
    await authFetch(`/api/schedules/${job.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...job, enabled: !job.enabled }) })
    load()
  }
  const remove = async (job) => {
    if (!(await askConfirm({ title: `Delete "${job.name}"?`, message: "It will no longer run.", confirmLabel: "Delete", danger: true }))) return
    await authFetch(`/api/schedules/${job.id}`, { method: "DELETE" })
    load()
  }
  const runNow = async (job) => {
    await authFetch(`/api/schedules/${job.id}/run`, { method: "POST" })
    toast.success("Started. The result shows here and in Activity.")
    setTimeout(load, 4000)
  }

  if (!data) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
  const set = (c) => setForm((f) => ({ ...f, ...c }))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Times use your browser's time zone ({tz}).</p>
        <button onClick={() => setForm({ ...blank })} className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"><Plus className="h-4 w-4" /> New task</button>
      </div>

      {form && (
        <section className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm text-muted-foreground">What should it do?
              <Select className={`${field} w-full`} value={form.action} onChange={(e) => set({ action: e.target.value, target: "", ...(e.target.value === "disk-check" ? { kind: "weekly", days: [0], time: "09:00" } : {}) })}>
                {Object.entries(data.actions).map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}
              </Select>
            </label>
            <label className="space-y-1 text-sm text-muted-foreground">Name (optional)
              <input className={`${field} w-full`} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="Nightly backup" />
            </label>
            {form.action === "container" && (
              <>
                <label className="space-y-1 text-sm text-muted-foreground">Container
                  <Select className={`${field} w-full`} value={form.target} onChange={(e) => set({ target: e.target.value })}><option value="">Choose…</option>{containers.map((c) => <option key={c}>{c}</option>)}</Select>
                </label>
                <label className="space-y-1 text-sm text-muted-foreground">Action
                  <Select className={`${field} w-full`} value={form.param} onChange={(e) => set({ param: e.target.value })}><option value="restart">Restart</option><option value="start">Start</option><option value="stop">Stop</option></Select>
                </label>
              </>
            )}
            {form.action === "stack" && (
              <label className="space-y-1 text-sm text-muted-foreground">Stack
                <Select className={`${field} w-full`} value={form.target} onChange={(e) => set({ target: e.target.value })}><option value="">Choose…</option>{stacks.map((s) => <option key={s}>{s}</option>)}</Select>
              </label>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-sm text-muted-foreground">When
              <Select className={`${field} block`} value={form.kind} onChange={(e) => set({ kind: e.target.value })}>
                <option value="daily">Every day</option><option value="weekly">On certain days</option><option value="interval">Every few hours</option><option value="once">Once</option>
              </Select>
            </label>
            {(form.kind === "daily" || form.kind === "weekly") && <label className="space-y-1 text-sm text-muted-foreground">At<TimeField className={field} value={form.time} onChange={(v) => set({ time: v })} /></label>}
            {form.kind === "interval" && <label className="space-y-1 text-sm text-muted-foreground">Hours<input type="number" min="1" className={`${field} block w-24`} value={form.everyHours} onChange={(e) => set({ everyHours: e.target.value })} /></label>}
            {form.kind === "once" && <label className="space-y-1 text-sm text-muted-foreground">Date and time<DateTimeField className={field} value={form.at} onChange={(v) => set({ at: v })} /></label>}
          </div>
          {form.kind === "weekly" && (
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((d, i) => (
                <button key={d} type="button" aria-pressed={form.days.includes(i)} onClick={() => set({ days: form.days.includes(i) ? form.days.filter((x) => x !== i) : [...form.days, i] })}
                  className={`rounded-lg border px-3 py-1 text-sm ${form.days.includes(i) ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"}`}>{d}</button>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <button onClick={save} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Save task</button>
            <button onClick={() => setForm(null)} className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:text-foreground">Cancel</button>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        {data.jobs.map((j) => (
          <div key={j.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-3 last:border-0">
            <div className="min-w-0 flex-1">
              <p className={`truncate font-medium ${j.enabled ? "" : "text-muted-foreground line-through"}`}>{j.name}</p>
              <p className="truncate text-xs text-muted-foreground">{describeWhat(j, data.actions)}. {describeWhen(j)}.{j.lastRun ? ` Last run ${new Date(j.lastRun.t).toLocaleString()}: ${j.lastRun.ok ? "ok" : "failed, "}${j.lastRun.ok ? "" : j.lastRun.msg}` : ""}</p>
            </div>
            <label className="flex items-center gap-1.5 text-sm text-muted-foreground"><input type="checkbox" checked={j.enabled} onChange={() => toggle(j)} /> On</label>
            <button onClick={() => runNow(j)} title="Run now" aria-label="Run now" className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary"><Play className="h-4 w-4" /></button>
            <button onClick={() => remove(j)} title="Delete" aria-label="Delete" className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        {data.jobs.length === 0 && !form && <p className="p-6 text-sm text-muted-foreground">No tasks yet. Good first ones: a daily "Back up now" at 03:30, and a weekly "Check for updates and tell me".</p>}
      </section>
    </div>
  )
}

import React, { useEffect, useState, useCallback } from "react"
import { DatabaseBackup, Loader2, CheckCircle2, AlertCircle } from "lucide-react"
import { authFetch } from "../../lib/api"
import { useToast } from "../Toast"

const MB = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1048576))} MB`)
const field = "w-full rounded-lg border border-border bg-input/40 px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"

export function BackupsTab() {
  const toast = useToast()
  const [state, setState] = useState(null)
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (keepForm = true) => {
    const res = await authFetch("/api/backups")
    if (!res.ok) return
    const j = await res.json()
    setState(j)
    if (!keepForm || !form) setForm({ dest: j.config.dest, keep: j.config.keep, sources: j.config.sources.join("\n"), excludes: j.config.excludes.join("\n") })
  }, [form])

  useEffect(() => { load(false) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!state?.running) return
    const t = setInterval(() => load(true), 2000)
    return () => clearInterval(t)
  }, [state?.running, load])

  const lines = (s) => s.split("\n").map((x) => x.trim()).filter(Boolean)

  const save = async () => {
    setSaving(true)
    try {
      const res = await authFetch("/api/backups/config", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dest: form.dest, keep: form.keep, sources: lines(form.sources), excludes: lines(form.excludes) }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.message || "Could not save")
      setState(j)
      toast.success("Backup settings saved")
    } catch (e) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  const run = async () => {
    const res = await authFetch("/api/backups/run", { method: "POST" })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) return toast.error(j.message || "Could not start the backup")
    setState((s) => ({ ...s, running: true }))
  }

  if (!state || !form) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
  const last = state.last

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-semibold"><DatabaseBackup className="h-4 w-4 text-primary" /> Last backup</h3>
          {last ? (
            <p className={`mt-1 flex items-center gap-1.5 text-sm ${last.ok ? "text-muted-foreground" : "text-destructive"}`}>
              {last.ok ? <CheckCircle2 className="h-4 w-4 text-chart-2" /> : <AlertCircle className="h-4 w-4" />}
              {new Date(last.t).toLocaleString()}. {last.ok ? `${MB(last.bytes)} in ${last.seconds}s.${last.warning ? ` ${last.warning}.` : ""}` : `Failed: ${last.error}`}
            </p>
          ) : <p className="mt-1 text-sm text-muted-foreground">No backup has run yet. To make them automatic, add a daily "Back up now" task under Schedules.</p>}
        </div>
        <button onClick={run} disabled={state.running} className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
          {state.running && <Loader2 className="h-4 w-4 animate-spin" />}{state.running ? "Backing up…" : "Back up now"}
        </button>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h3 className="font-semibold">What gets backed up</h3>
        <label className="block space-y-1 text-sm text-muted-foreground">Folders to back up (one per line)
          <textarea className={`${field} h-20 font-mono`} value={form.sources} onChange={(e) => setForm({ ...form, sources: e.target.value })} />
        </label>
        <label className="block space-y-1 text-sm text-muted-foreground">Skip anything matching (one per line). Defaults skip caches, logs and camera recordings, so media is never copied.
          <textarea className={`${field} h-28 font-mono`} value={form.excludes} onChange={(e) => setForm({ ...form, excludes: e.target.value })} />
        </label>
        <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
          <label className="block space-y-1 text-sm text-muted-foreground">Save backups to
            <input className={`${field} font-mono`} value={form.dest} onChange={(e) => setForm({ ...form, dest: e.target.value })} />
          </label>
          <label className="block space-y-1 text-sm text-muted-foreground">Keep the last
            <input className={field} type="number" min="1" max="60" value={form.keep} onChange={(e) => setForm({ ...form, keep: e.target.value })} />
          </label>
        </div>
        <button onClick={save} disabled={saving} className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-secondary disabled:opacity-50">Save settings</button>
        <p className="text-xs text-muted-foreground">Databases are copied while their apps run, which is usually fine for small ones (SQLite). For Postgres, such as Immich's, also use the app's own database backup.</p>
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <h3 className="border-b border-border px-4 py-3 font-semibold">Saved backups</h3>
        {state.files.map((f) => (
          <div key={f.name} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5 text-sm last:border-0">
            <span className="min-w-0 truncate font-mono text-xs">{f.name}</span>
            <span className="shrink-0 text-muted-foreground">{MB(f.bytes)}, {new Date(f.t).toLocaleDateString()}</span>
          </div>
        ))}
        {state.files.length === 0 && <p className="p-4 text-sm text-muted-foreground">None yet.</p>}
        {state.files.length > 0 && <p className="border-t border-border p-4 text-xs text-muted-foreground">To restore, stop the app, then run on the server: <code className="font-mono">tar -xzf {state.config.dest}/{state.files[0].name} -C /</code>. Restoring is manual on purpose, so a click can't overwrite live data.</p>}
      </section>
    </div>
  )
}

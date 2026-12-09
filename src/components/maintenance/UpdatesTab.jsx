import React, { useEffect, useState, useCallback } from "react"
import { RefreshCw, Download, CheckCircle2, AlertCircle, HelpCircle, Loader2 } from "lucide-react"
import { authFetch, streamFetch } from "../../lib/api"
import { useToast } from "../Toast"
import { useConfirm } from "../ConfirmDialog"
import { OutputPane } from "../OutputPane"

const ago = (t) => {
  if (!t) return "never"
  const m = Math.round((Date.now() - t) / 60000)
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`
}

function Badge({ status }) {
  const map = {
    update: ["Update available", "text-chart-4", AlertCircle],
    current: ["Up to date", "text-chart-2", CheckCircle2],
    unknown: ["Can't check", "text-muted-foreground", HelpCircle],
    local: ["Built locally", "text-muted-foreground", HelpCircle],
  }
  const [label, tone, Icon] = map[status] || map.unknown
  return <span className={`inline-flex items-center gap-1.5 text-sm ${tone}`}><Icon className="h-4 w-4" />{label}</span>
}

// After the app updates itself it goes away for a moment. Wait for it to come
// back, then reload so the new version is loaded.
async function waitForRestart(setNote) {
  const started = Date.now()
  let wentDown = false
  while (Date.now() - started < 5 * 60_000) {
    await new Promise((r) => setTimeout(r, 2000))
    try {
      const r = await fetch("/api/setup-status", { cache: "no-store" })
      if (r.ok && wentDown) { setNote("Updated. Reloading…"); setTimeout(() => window.location.reload(), 800); return true }
      if (r.ok && Date.now() - started > 90_000) return false // never went down: update didn't start
    } catch {
      wentDown = true
      setNote("Restarting…")
    }
  }
  return false
}

export function UpdatesTab() {
  const toast = useToast()
  const askConfirm = useConfirm()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [out, setOut] = useState({ text: "", running: false })
  const [note, setNote] = useState("")
  const [includeSelf, setIncludeSelf] = useState(true)
  const [prune, setPrune] = useState(true)

  const load = useCallback(async (refresh = false) => {
    setLoading(true)
    setError("")
    try {
      const res = await authFetch(`/api/updates${refresh ? "?refresh=1" : ""}`)
      const j = await res.json()
      if (!res.ok) throw new Error(j.message)
      setData(j)
    } catch (e) {
      setError(e.message || "Could not check for updates")
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { load() }, [load])

  const apply = async ({ stacks = [], self = false }) => {
    setOut({ text: "", running: true })
    setNote("")
    const r = await streamFetch("/api/updates/apply", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stacks, self, prune }),
    }, (c) => setOut((o) => ({ ...o, text: o.text + c })))
    setOut((o) => ({ ...o, running: false }))
    if (!r.ok && !r.text.includes("[")) {
      let msg = r.text
      try { msg = JSON.parse(r.text).message } catch { /* plain text */ }
      toast.error(msg || "Update failed")
      return
    }
    if (self && r.text.includes("[self-update started")) {
      setNote("Updating this app…")
      const ok = await waitForRestart(setNote)
      if (!ok) {
        const log = await authFetch("/api/updates/self-log").then((x) => x.json()).catch(() => ({}))
        setOut((o) => ({ ...o, text: `${o.text}\nThe app did not come back with a new version. Updater log:\n${log.log || "(empty)"}\n` }))
        setNote("")
      }
      return
    }
    if (r.ok) toast.success("Updates finished"); else toast.error("Some updates had problems. See the output.")
    load(true)
  }

  const pending = (data?.stacks || []).filter((s) => s.hasUpdate)
  const selfAvail = data?.self?.available

  const updateAll = async () => {
    const withSelf = includeSelf && selfAvail
    const ok = await askConfirm({
      title: `Update ${pending.length} stack${pending.length === 1 ? "" : "s"}${withSelf ? " and this app" : ""}?`,
      message: "New images are downloaded and the containers are recreated. Each stack's compose file is saved first. Volumes and data are kept." + (withSelf ? " This app restarts last and the page reloads." : ""),
      confirmLabel: "Update",
    })
    if (ok) apply({ stacks: pending.map((s) => s.name), self: withSelf })
  }

  const updateSelf = async () => {
    const ok = await askConfirm({
      title: "Update this app?",
      message: "It rebuilds from the latest code and restarts. If the build fails, the current version keeps running.",
      confirmLabel: "Update this app",
    })
    if (ok) apply({ self: true })
  }

  const busy = out.running || Boolean(note)
  const self = data?.self

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {data ? `Checked ${ago(data.checkedAt)}. Registries are asked at most every 30 minutes.` : "Checking…"}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-sm text-muted-foreground"><input type="checkbox" checked={prune} onChange={(e) => setPrune(e.target.checked)} /> Remove old images afterwards</label>
          <button onClick={() => load(true)} disabled={loading || busy} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Check now
          </button>
          <button onClick={updateAll} disabled={busy || (!pending.length && !(includeSelf && selfAvail))} className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50">
            <Download className="h-4 w-4" /> Update all{pending.length ? ` (${pending.length})` : ""}
          </button>
        </div>
      </div>

      {error && <p className="rounded-xl border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
      {note && <p className="flex items-center gap-2 rounded-xl border border-border bg-card p-3 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> {note}</p>}

      <OutputPane text={out.text} running={out.running} className="max-h-72" />

      {self && (
        <section className="rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold">This app (Homelab OS)</h3>
              <p className="text-sm text-muted-foreground">
                {self.canUpdate
                  ? <>Built {self.builtAt ? new Date(self.builtAt).toLocaleString() : "at an unknown time"}{self.latest ? `. Latest change: "${self.latest.message}" (${self.latest.sha})` : ""}</>
                  : self.reason}
              </p>
              {self.note && <p className="text-xs text-muted-foreground">{self.note}</p>}
            </div>
            {self.canUpdate && (
              <div className="flex items-center gap-3">
                <span className={`text-sm ${self.available ? "text-chart-4" : "text-chart-2"}`}>{self.available ? "Update available" : "Up to date"}</span>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={includeSelf} onChange={(e) => setIncludeSelf(e.target.checked)} /> include in Update all</label>
                <button onClick={updateSelf} disabled={busy} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-50">Update this app</button>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        {data?.stacks?.length === 0 && <p className="p-6 text-sm text-muted-foreground">No compose stacks are running yet. Install an app from the App Store or create a stack.</p>}
        {(data?.stacks || []).map((s) => (
          <div key={s.name} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-3 last:border-0">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{s.name}</p>
              <p className="truncate text-xs text-muted-foreground">{s.containers.map((c) => c.image.split("/").pop()).join(", ")}</p>
            </div>
            <Badge status={s.hasUpdate ? "update" : s.containers.every((c) => c.status === "current") ? "current" : s.containers.some((c) => c.status === "current") ? "current" : s.containers[0]?.status} />
            <button onClick={() => apply({ stacks: [s.name] })} disabled={busy || !s.hasUpdate} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-40">Update</button>
          </div>
        ))}
      </section>

      <p className="text-xs text-muted-foreground">Containers started with plain docker run (not compose) and locally built images aren't checked. Before updating, each stack's compose file is saved so you can load an older version from the stack editor.</p>
    </div>
  )
}

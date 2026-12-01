import React, { useCallback, useEffect, useState } from "react"
import { Trash2, Loader2, Eraser } from "lucide-react"
import { authFetch } from "../lib/api"
import { glass } from "./UIHelpers"
import { useToast } from "./Toast"
import { useConfirm } from "./ConfirmDialog"

const bytes = (n) => {
  if (n == null) return "unknown size"
  if (!n) return "0 B"
  const u = ["B", "KB", "MB", "GB", "TB"]
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)))
  const v = n / 1024 ** i
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`
}

const btn = "flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border bg-secondary/40 px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"

function useResource(kind) {
  const toast = useToast()
  const [items, setItems] = useState(null)
  const load = useCallback(async () => {
    try {
      const res = await authFetch(`/api/docker/${kind}`)
      if (!res.ok) throw new Error()
      setItems(await res.json())
    } catch {
      setItems([])
      toast.error(`Could not load ${kind}`)
    }
  }, [kind, toast])
  useEffect(() => { load() }, [load])
  return [items, load]
}

async function call(path, method, body) {
  const res = await authFetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.message || "Failed")
  return j
}

function Shell({ items, empty, actions, children }) {
  return (
    <div className="space-y-3">
      {actions && <div className="flex justify-end gap-2">{actions}</div>}
      <div className={`divide-y divide-border overflow-hidden rounded-2xl ${glass}`}>
        {items === null ? <p className="p-8 text-center text-sm text-muted-foreground">Loading...</p> : items.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">{empty}</p> : children}
      </div>
    </div>
  )
}

function Row({ title, sub, badge, busy, canRemove, onRemove }) {
  return (
    <div className="flex items-center justify-between gap-3 p-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate font-mono text-sm">{title}</span>
          {badge && <span className="shrink-0 rounded-full border border-border px-2 text-[10px] text-muted-foreground">{badge}</span>}
        </div>
        <p className="truncate text-[11px] text-muted-foreground">{sub}</p>
      </div>
      <button className={btn} disabled={!canRemove || busy} onClick={onRemove} title={canRemove ? "Remove" : "In use"}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
      </button>
    </div>
  )
}

function useActions(reload) {
  const toast = useToast()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(null)
  const run = async (key, opts, fn, done) => {
    if (!(await confirm({ danger: true, confirmLabel: "Remove", ...opts }))) return
    setBusy(key)
    try {
      const r = await fn()
      toast.success(done ? done(r) : "Removed")
      await reload()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(null)
    }
  }
  return { busy, run }
}

export function ImagesTab() {
  const [items, reload] = useResource("images")
  const { busy, run } = useActions(reload)
  const unused = (items || []).filter((i) => !i.inUse)
  const dangling = unused.filter((i) => i.dangling)
  const sum = (l) => l.reduce((a, i) => a + i.sizeBytes, 0)
  return (
    <Shell items={items} empty="No images." actions={
      <>
        <button className={btn} disabled={!dangling.length || !!busy} onClick={() => run("pd", { title: "Remove untagged images?", message: `${dangling.length} untagged images, about ${bytes(sum(dangling))}.` }, () => call("/api/docker/images/prune", "POST", { all: false }), (r) => `Freed ${bytes(r.reclaimedBytes)}`)}>
          <Eraser className="h-3.5 w-3.5" /> Prune untagged
        </button>
        <button className={btn} disabled={!unused.length || !!busy} onClick={() => run("pa", { title: "Remove all unused images?", message: `${unused.length} images no container uses, about ${bytes(sum(unused))}. They download again if needed.` }, () => call("/api/docker/images/prune", "POST", { all: true }), (r) => `Freed ${bytes(r.reclaimedBytes)}`)}>
          <Eraser className="h-3.5 w-3.5" /> Prune unused
        </button>
      </>
    }>
      {(items || []).map((i) => (
        <Row key={i.id} title={i.tags[0] || i.id.replace("sha256:", "").slice(0, 12)} badge={i.inUse ? "in use" : i.dangling ? "untagged" : null}
          sub={`${bytes(i.sizeBytes)}${i.tags.length > 1 ? `, ${i.tags.length} tags` : ""}`}
          canRemove={!i.inUse} busy={busy === i.id}
          onRemove={() => run(i.id, { title: "Remove image?", message: i.tags.join(", ") || i.id }, () => call(`/api/docker/images/${encodeURIComponent(i.id)}`, "DELETE"))} />
      ))}
    </Shell>
  )
}

export function VolumesTab() {
  const [items, reload] = useResource("volumes")
  const { busy, run } = useActions(reload)
  const unused = (items || []).filter((v) => !v.inUse)
  return (
    <Shell items={items} empty="No volumes." actions={
      <button className={btn} disabled={!unused.length || !!busy} onClick={() => run("pv", { title: "Remove unused volumes?", message: `${unused.length} volumes no container uses. Their data is deleted and cannot be recovered.`, confirmLabel: "Delete data" }, () => call("/api/docker/volumes/remove-unused", "POST", { names: unused.map((v) => v.name) }), (r) => `Removed ${r.removed.length}`)}>
        <Eraser className="h-3.5 w-3.5" /> Remove unused
      </button>
    }>
      {(items || []).map((v) => (
        <Row key={v.name} title={v.name} badge={v.inUse ? "in use" : null}
          sub={v.usedBy.length ? `Used by ${v.usedBy.join(", ")}` : bytes(v.sizeBytes)}
          canRemove={!v.inUse} busy={busy === v.name}
          onRemove={() => run(v.name, { title: "Delete volume?", message: `${v.name} and its data will be deleted. This cannot be undone.`, confirmLabel: "Delete data" }, () => call(`/api/docker/volumes/${encodeURIComponent(v.name)}`, "DELETE"))} />
      ))}
    </Shell>
  )
}

export function NetworksTab() {
  const [items, reload] = useResource("networks")
  const { busy, run } = useActions(reload)
  const unused = (items || []).filter((n) => !n.inUse && !n.builtin)
  return (
    <Shell items={items} empty="No networks." actions={
      <button className={btn} disabled={!unused.length || !!busy} onClick={() => run("pn", { title: "Remove unused networks?", message: `${unused.length} networks no container uses.` }, () => call("/api/docker/networks/prune", "POST"), (r) => `Removed ${r.removed}`)}>
        <Eraser className="h-3.5 w-3.5" /> Prune unused
      </button>
    }>
      {(items || []).map((n) => (
        <Row key={n.id} title={n.name} badge={n.builtin ? "built in" : n.inUse ? "in use" : null}
          sub={`${n.driver}${n.usedBy.length ? `, ${n.usedBy.join(", ")}` : ""}`}
          canRemove={!n.builtin && !n.inUse} busy={busy === n.id}
          onRemove={() => run(n.id, { title: "Remove network?", message: n.name }, () => call(`/api/docker/networks/${encodeURIComponent(n.id)}`, "DELETE"))} />
      ))}
    </Shell>
  )
}

import React, { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Folder, ChevronRight, ArrowUp, Loader2, X } from "lucide-react"
import { authFetch } from "../../lib/api"
import { glass } from "../UIHelpers"

// Pick a destination folder on the same drive, then move the chosen items there.
export function MovePicker({ root, start = "/", paths, onClose, onDone }) {
  const [cwd, setCwd] = useState(start)
  const [dirs, setDirs] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    let live = true
    setLoading(true)
    authFetch(`/api/files/list?root=${root}&path=${encodeURIComponent(cwd)}`)
      .then(async (r) => ({ ok: r.ok, data: await r.json() }))
      .then(({ ok, data }) => {
        if (!live) return
        if (!ok) throw new Error(data.message || "Cannot open that folder")
        setError("")
        setDirs((data.entries || []).filter((e) => e.dir).map((e) => e.name))
      })
      .catch((e) => { if (live) { setError(e.message); setDirs([]) } })
      .finally(() => live && setLoading(false))
    return () => { live = false }
  }, [root, cwd])

  const join = (name) => (cwd === "/" ? "" : cwd) + "/" + name
  const up = () => setCwd(cwd.replace(/\/[^/]+\/?$/, "") || "/")
  // A folder can't be moved into itself.
  const blocked = (name) => paths.includes(join(name))
  const here = paths.some((p) => p.replace(/\/[^/]+$/, "") === (cwd === "/" ? "" : cwd))

  const move = async () => {
    setBusy(true)
    setError("")
    let moved = 0
    for (const p of paths) {
      const res = await authFetch("/api/files/move", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ root, path: p, dest: cwd }) })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        setError(d.message || "Move failed")
        setBusy(false)
        if (moved) onDone(moved)
        return
      }
      moved++
    }
    setBusy(false)
    onDone(moved)
  }

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className={`flex max-h-[85vh] w-full max-w-md flex-col gap-3 rounded-t-2xl p-5 sm:rounded-2xl ${glass}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Move to">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">Move {paths.length} item{paths.length > 1 ? "s" : ""} to</h3>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-muted-foreground hover:text-foreground"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <button onClick={up} disabled={cwd === "/"} aria-label="Up one folder" className="rounded-lg border border-border p-1.5 disabled:opacity-40"><ArrowUp className="h-4 w-4" /></button>
          <span className="min-w-0 truncate font-mono text-xs">{cwd}</span>
        </div>
        <ul className="min-h-40 flex-1 divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {loading ? (
            <li className="flex items-center justify-center p-6 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /></li>
          ) : dirs.length === 0 ? (
            <li className="p-4 text-sm text-muted-foreground">No folders here. You can still move into this one.</li>
          ) : dirs.map((d) => (
            <li key={d}>
              <button onClick={() => setCwd(join(d))} disabled={blocked(d)} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm hover:bg-secondary disabled:opacity-40">
                <Folder className="h-4 w-4 shrink-0 text-primary" /> <span className="flex-1 truncate">{d}</span> <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="inline-flex h-9 items-center rounded-xl border border-border bg-secondary/40 px-3.5 text-xs font-semibold text-muted-foreground hover:text-foreground">Cancel</button>
          <button onClick={move} disabled={busy || here} title={here ? "Already in this folder" : undefined} className="inline-flex h-9 items-center gap-2 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Move here
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

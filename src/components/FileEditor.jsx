import React, { useEffect, useState } from "react"
import { X, Save, Loader2 } from "lucide-react"
import { authFetch } from "../lib/api"
import { useToast } from "./Toast"
import { useConfirm } from "./ConfirmDialog"

// Plain-text editor for small config files (compose files, .env, notes).
export function FileEditor({ root, path, name, onClose }) {
  const toast = useToast()
  const askConfirm = useConfirm()
  const [text, setText] = useState(null)
  const [orig, setOrig] = useState("")
  const [mtime, setMtime] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    let live = true
    authFetch(`/api/files/text?root=${root}&path=${encodeURIComponent(path)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.message || "Can't open this file")
        if (live) { setText(d.content); setOrig(d.content); setMtime(d.mtime) }
      })
      .catch((e) => live && setError(e.message))
    return () => { live = false }
  }, [root, path])

  const dirty = text !== null && text !== orig

  const save = async () => {
    setSaving(true)
    try {
      const r = await authFetch("/api/files/text", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ root, path, content: text, mtime }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.message || "Save failed")
      setOrig(text)
      setMtime(d.mtime)
      toast.success("Saved")
    } catch (e) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  const close = async () => {
    if (dirty && !(await askConfirm({ title: "Unsaved changes", message: "Close without saving?", confirmLabel: "Close anyway", danger: true }))) return
    onClose()
  }

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (dirty && !saving) save() }
      if (e.key === "Escape") close()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background" role="dialog" aria-label={`Editing ${name}`}>
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <p className="min-w-0 truncate font-medium">{name}{dirty && <span className="ml-2 text-sm text-muted-foreground">unsaved changes</span>}</p>
        <div className="flex items-center gap-2">
          <button onClick={save} disabled={!dirty || saving} className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
          </button>
          <button onClick={close} aria-label="Close" className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"><X className="h-5 w-5" /></button>
        </div>
      </div>
      {error ? (
        <p className="p-6 text-destructive">{error}</p>
      ) : text === null ? (
        <div className="flex flex-1 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          className="min-h-0 flex-1 resize-none bg-card p-4 font-mono text-sm leading-relaxed outline-none"
          aria-label={`Contents of ${name}`}
        />
      )}
    </div>
  )
}

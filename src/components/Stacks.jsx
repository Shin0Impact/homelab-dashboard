import React, { useState, useEffect, useCallback, useRef } from "react"
import { Plus, AlertCircle } from "lucide-react"
import { authFetch, streamFetch } from "../lib/api"
import { dockerRunToCompose } from "../lib/dockerRun"
import { useToast } from "./Toast"
import { useConfirm } from "./ConfirmDialog"
import { StackCard } from "./stacks/StackCard"
import { StackEditor } from "./stacks/StackEditor"
import { glass } from "./stacks/styles"
import { TEMPLATE } from "./stacks/template"
import { Chips } from "./Chips"
import { Toolbar, Count, SearchBox, toolBtn } from "./Toolbar"

const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/

export function Stacks({ onRefresh, isAdmin = true, intent, clearIntent }) {
  const toast = useToast()
  const askConfirm = useConfirm()

  const [stacks, setStacks] = useState([])
  const [root, setRoot] = useState("")
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [cat, setCat] = useState("All")

  const [output, setOutput] = useState({ name: null, text: "", running: false })

  const [editor, setEditor] = useState(null) // { name, isNew, tab, compose, env, loading }
  const [saving, setSaving] = useState(false)
  const [logs, setLogs] = useState({ name: null, text: "", live: false })
  const logAbort = useRef(null)
  const [history, setHistory] = useState([])
  const [runImport, setRunImport] = useState(null) // null = closed, string = text in the box
  const [editorOutput, setEditorOutput] = useState("")

  const load = useCallback(async () => {
    try {
      const res = await authFetch("/api/stacks")
      if (!res.ok) throw new Error("Failed to load stacks")
      const data = await res.json()
      setStacks(data.stacks || [])
      setRoot(data.root || "")
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [load])

  const afterChange = async () => {
    await load()
    if (onRefresh) onRefresh()
  }

  const closeLogs = useCallback(() => {
    logAbort.current?.abort()
    logAbort.current = null
    setLogs({ name: null, text: "", live: false })
  }, [])
  useEffect(() => () => logAbort.current?.abort(), [])
  useEffect(() => { if (!editor) setRunImport(null) }, [editor])
  const editingName = editor && !editor.isNew ? editor.name : null
  useEffect(() => {
    setHistory([])
    if (!editingName) return
    authFetch(`/api/stacks/${encodeURIComponent(editingName)}/history`).then((r) => (r.ok ? r.json() : [])).then(setHistory).catch(() => {})
  }, [editingName])
  const loadVersion = async (file) => {
    if (!file) return
    const r = await authFetch(`/api/stacks/${encodeURIComponent(editor.name)}/history/${encodeURIComponent(file)}`)
    const j = await r.json().catch(() => ({}))
    if (!r.ok) return toast.error(j.message || "Could not load that version")
    setEditor((ed) => ({ ...ed, tab: "compose", compose: j.compose }))
    toast.success("Loaded. Review it, then Save & Deploy to go back to it.")
  }

  const openLogs = async (name) => {
    logAbort.current?.abort()
    const ctrl = new AbortController()
    logAbort.current = ctrl
    setLogs({ name, text: "", live: true })
    try {
      const res = await authFetch(`/api/stacks/${encodeURIComponent(name)}/logs?tail=300`, { signal: ctrl.signal })
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.message || "Could not open logs")
      }
      const reader = res.body.getReader()
      const dec = new TextDecoder()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        setLogs((l) => (l.name === name ? { ...l, text: (l.text + dec.decode(value, { stream: true })).slice(-200000) } : l))
      }
    } catch (err) {
      if (err.name !== "AbortError") setLogs((l) => (l.name === name ? { ...l, text: l.text + `\n[${err.message}]\n` } : l))
    } finally {
      if (logAbort.current === ctrl) setLogs((l) => ({ ...l, live: false }))
    }
  }

  const importRun = () => {
    try {
      const { yaml, name, warnings } = dockerRunToCompose(runImport)
      setEditor((ed) => ({ ...ed, tab: "compose", compose: yaml, name: ed.isNew && !ed.name ? name : ed.name }))
      setRunImport(null)
      if (warnings.length) toast.error(warnings.join(" "))
      else toast.success("Converted. Check the result, then deploy.")
    } catch (err) {
      toast.error(err.message)
    }
  }

  const runAction = async (name, action) => {
    if (!isAdmin) return
    if (action === "down") {
      const ok = await askConfirm({
        title: `Take "${name}" down?`,
        message: "Stops and removes this stack's containers. Volumes and files are kept.",
        confirmLabel: "Down",
        danger: true,
      })
      if (!ok) return
    }
    setOutput({ name, text: "", running: true })
    const result = await streamFetch(`/api/stacks/${encodeURIComponent(name)}/${action}`, { method: "POST" }, (chunk) =>
      setOutput((o) => ({ ...o, text: o.text + chunk }))
    )
    if (!result.ok && !result.text.includes("[")) {
      let msg = result.text
      try { msg = JSON.parse(result.text).message } catch { /* plain text */ }
      setOutput((o) => ({ ...o, text: o.text + `\n${msg}\n` }))
    }
    setOutput((o) => ({ ...o, running: false }))
    if (result.ok) toast.success(`${name}: ${action} finished`)
    else toast.error(`${name}: ${action} failed`)
    afterChange()
  }

  const openEditor = async (name) => {
    setEditorOutput("")
    setEditor({ name, isNew: false, tab: "compose", compose: "", env: "", loading: true })
    try {
      const res = await authFetch(`/api/stacks/${encodeURIComponent(name)}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || "Failed to load stack")
      setEditor({ name, isNew: false, tab: "compose", compose: data.compose, env: data.env, loading: false })
    } catch (err) {
      toast.error(err.message)
      setEditor(null)
    }
  }

  const openNew = () => {
    setEditorOutput("")
    setEditor({ name: "", isNew: true, tab: "compose", compose: TEMPLATE, env: "", loading: false })
  }

  // "New stack" from Home or the search box opens the editor straight away.
  useEffect(() => {
    if (intent === "new" && isAdmin) { openNew(); clearIntent?.() }
  }, [intent]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (deploy) => {
    if (!isAdmin || !editor) return
    setSaving(true)
    setEditorOutput("")
    try {
      if (editor.isNew) {
        if (!NAME_RE.test(editor.name)) throw new Error("Name: lowercase letters, numbers, - or _")
        const res = await authFetch("/api/stacks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: editor.name, compose: editor.compose, env: editor.env }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error([data.message, data.details].filter(Boolean).join("\n"))
        if (deploy) {
          const r = await streamFetch(`/api/stacks/${editor.name}/up`, { method: "POST" }, (c) => setEditorOutput((t) => t + c))
          if (!r.ok) throw new Error("Deploy failed, see output")
        }
        toast.success(`Stack "${editor.name}" created`)
        setEditor(null)
      } else {
        const r = await streamFetch(
          `/api/stacks/${encodeURIComponent(editor.name)}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ compose: editor.compose, env: editor.env, deploy }),
          },
          (c) => setEditorOutput((t) => t + c)
        )
        if (!r.ok) {
          let msg = r.text
          try { const j = JSON.parse(r.text); msg = [j.message, j.details].filter(Boolean).join("\n") } catch { /* stream */ }
          if (!deploy || !r.text.includes("[")) throw new Error(msg)
          throw new Error("Deploy failed and was rolled back, see output")
        }
        toast.success(deploy ? `Stack "${editor.name}" deployed` : `Saved ${editor.name}`)
        if (!deploy) setEditor(null)
      }
      afterChange()
    } catch (err) {
      setEditorOutput((t) => t + (t ? "\n" : "") + err.message)
      toast.error("Not applied, see message")
    } finally {
      setSaving(false)
    }
  }

  const remove = async (name) => {
    if (!isAdmin) return
    const ok = await askConfirm({
      title: `Delete "${name}"?`,
      message: "Takes the stack down and moves its folder to .trash (recoverable by hand). Volumes are not deleted.",
      confirmLabel: "Delete",
      danger: true,
    })
    if (!ok) return
    const res = await authFetch(`/api/stacks/${encodeURIComponent(name)}`, { method: "DELETE" })
    const data = await res.json().catch(() => ({}))
    if (res.ok) toast.success(data.message || "Deleted")
    else toast.error(data.message || "Delete failed")
    afterChange()
  }

  const stackCats = [...new Set(stacks.map((s) => s.category).filter(Boolean))].sort()
  const filtered = stacks.filter((s) => s.name.toLowerCase().includes(search.toLowerCase()) && (cat === "All" || s.category === cat))

  return (
    <div className="min-h-full w-full space-y-5 p-4 text-foreground sm:p-6 md:p-8">
      <Toolbar
        title="Stacks"
        left={<><Count>{filtered.length}</Count>{root && <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">{root}</span>}</>}
      >
        <SearchBox value={search} onChange={setSearch} placeholder="Search stacks…" />
        <button onClick={openNew} disabled={!isAdmin} title={!isAdmin ? "Admin access required" : undefined} className={`hidden md:inline-flex ${toolBtn("soft")}`}>
          <Plus className="h-4 w-4" /> New Stack
        </button>
      </Toolbar>

      {stackCats.length > 1 && (
        <Chips options={["All", ...stackCats]} value={cat} onChange={setCat} />
      )}

      <div className="grid grid-cols-1 gap-3">
        {filtered.map((s) => (
          <StackCard key={s.name} stack={s} isAdmin={isAdmin} output={output} logs={logs} closeLogs={closeLogs} openLogs={openLogs} openEditor={openEditor} runAction={runAction} remove={remove} />
        ))}

        {!loading && filtered.length === 0 && (
          <div className={`flex flex-col items-center gap-2 rounded-2xl p-8 text-center text-sm text-muted-foreground ${glass}`}>
            <AlertCircle className="h-6 w-6" />
            <p>No stacks found{root ? ` in ${root}` : ""}.</p>
          </div>
        )}
      </div>

      {editor && (
        <StackEditor editor={editor} setEditor={setEditor} saving={saving} history={history} runImport={runImport} setRunImport={setRunImport} editorOutput={editorOutput} loadVersion={loadVersion} importRun={importRun} save={save} />
      )}
    </div>
  )
}

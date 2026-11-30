import React, { useState, useEffect, useCallback, useRef } from "react"
import { Select } from "./Select"
import {
  Layers, Play, Square, RotateCw, Download, Trash2, FileCode, Plus, Search,
  AlertCircle, X, Save, Loader2, Rocket, Terminal,
} from "lucide-react"
import { authFetch, streamFetch } from "../lib/api"
import { dockerRunToCompose } from "../lib/dockerRun"
import { useToast } from "./Toast"
import { useConfirm } from "./ConfirmDialog"
import { OutputPane } from "./OutputPane"
import { CategoryTag } from "./UIHelpers"

const glass = "border border-border bg-card text-card-foreground  shadow-sm transition-colors"
const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/

const STATE_STYLE = {
  running: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20",
  partial: "bg-amber-500/10 text-amber-500 border-amber-500/20",
  stopped: "bg-rose-500/10 text-rose-500 border-rose-500/20",
  inactive: "bg-secondary text-muted-foreground border-border",
}

const TEMPLATE = `services:
  app:
    image: nginx:latest
    restart: unless-stopped
    ports:
      - "8080:80"
`

function ActionButton({ icon: Icon, label, onClick, disabled, tone = "secondary" }) {
  const tones = {
    secondary: "border-border bg-secondary text-secondary-foreground hover:bg-secondary/80",
    green: "border-emerald-500/20 bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25",
    red: "border-rose-500/20 bg-rose-500/15 text-rose-500 hover:bg-rose-500/25",
  }
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${tones[tone]}`}
    >
      <Icon className="h-3.5 w-3.5" /> <span className="hidden lg:inline">{label}</span>
    </button>
  )
}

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
          if (!r.ok) throw new Error("Deploy failed — see output")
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
          throw new Error("Deploy failed and was rolled back — see output")
        }
        toast.success(deploy ? `Stack "${editor.name}" deployed` : `Saved ${editor.name}`)
        if (!deploy) setEditor(null)
      }
      afterChange()
    } catch (err) {
      setEditorOutput((t) => t + (t ? "\n" : "") + err.message)
      toast.error("Not applied — see message")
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
    <div className="min-h-full w-full space-y-6 p-4 text-foreground sm:p-6 md:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-bold tracking-tight">Stacks</h2>
          <span className="rounded-full border border-border bg-secondary/80 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            {filtered.length}
          </span>
          {root && <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">{root}</span>}
        </div>
        <div className="flex flex-1 items-center justify-end gap-3 sm:max-w-md">
          <div className="relative w-full">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              placeholder="Search stacks..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-border bg-input/50 py-1.5 pl-9 pr-4 text-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <button
            onClick={openNew}
            disabled={!isAdmin}
            title={!isAdmin ? "Admin access required" : undefined}
            className="hidden shrink-0 items-center gap-2 rounded-xl border border-primary/30 bg-primary/15 px-3.5 md:flex py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-4 w-4" /> New Stack
          </button>
        </div>
      </div>

      {stackCats.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {["All", ...stackCats].map((c) => (
            <button key={c} onClick={() => setCat(c)} className={`rounded-full border px-3 py-1 text-xs font-medium ${cat === c ? "border-primary/30 bg-primary/15 text-primary" : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"}`}>{c}</button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3">
        {filtered.map((s) => {
          const showOut = output.name === s.name && (output.text || output.running)
          return (
            <div key={s.name} className={`space-y-3 rounded-2xl p-4 ${glass}`}>
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary ring-1 ring-primary/25">
                    <Layers className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-base font-semibold">{s.name}</h3>
                      {s.category && <CategoryTag category={s.category} />}
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATE_STYLE[s.state]}`}>
                        {s.state === "inactive" ? "Not deployed" : `${s.running}/${s.total} running`}
                      </span>
                      {!s.managed && (
                        <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground" title="Not in the stacks folder; actions only, no editing">
                          external
                        </span>
                      )}
                      {s.isSelf && <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">this app</span>}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {s.managed && (
                    <ActionButton icon={FileCode} label={isAdmin ? "Edit" : "View"} onClick={() => openEditor(s.name)} disabled={!isAdmin} />
                  )}
                  <ActionButton icon={Terminal} label="Logs" disabled={!isAdmin || s.state === "inactive"} onClick={() => (logs.name === s.name ? closeLogs() : openLogs(s.name))} />
                  <ActionButton icon={Play} label="Start" tone="green" disabled={!isAdmin || s.isSelf} onClick={() => runAction(s.name, s.state === "inactive" ? "up" : "start")} />
                  <ActionButton icon={Square} label="Stop" disabled={!isAdmin || s.isSelf || s.state === "inactive"} onClick={() => runAction(s.name, "stop")} />
                  <ActionButton icon={RotateCw} label="Restart" disabled={!isAdmin || s.isSelf || s.state === "inactive"} onClick={() => runAction(s.name, "restart")} />
                  <ActionButton icon={Download} label="Update" disabled={!isAdmin || s.isSelf} onClick={() => runAction(s.name, "update")} />
                  <ActionButton icon={Square} label="Down" tone="red" disabled={!isAdmin || s.isSelf || s.state === "inactive"} onClick={() => runAction(s.name, "down")} />
                  {s.managed && (
                    <ActionButton icon={Trash2} label="Delete" tone="red" disabled={!isAdmin || s.isSelf} onClick={() => remove(s.name)} />
                  )}
                </div>
              </div>
              {showOut && <OutputPane text={output.text} running={output.running} />}
              {logs.name === s.name && (
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{logs.live ? "Live logs, newest at the bottom" : "Log stream ended"}</span>
                    <button onClick={closeLogs} className="hover:text-foreground">Close logs</button>
                  </div>
                  <OutputPane text={logs.text || (logs.live ? "" : "No log output.")} running={logs.live} />
                </div>
              )}
            </div>
          )
        })}

        {!loading && filtered.length === 0 && (
          <div className={`flex flex-col items-center gap-2 rounded-2xl p-8 text-center text-sm text-muted-foreground ${glass}`}>
            <AlertCircle className="h-6 w-6" />
            <p>No stacks found{root ? ` in ${root}` : ""}.</p>
          </div>
        )}
      </div>

      {editor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !saving && setEditor(null)} />
          <div className={`relative flex max-h-[90vh] w-full max-w-3xl flex-col gap-4 rounded-2xl p-5 ${glass}`}>
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <FileCode className="h-5 w-5 text-primary" />
                {editor.isNew ? (
                  <input
                    autoFocus
                    placeholder="stack-name"
                    value={editor.name}
                    onChange={(e) => setEditor({ ...editor, name: e.target.value.toLowerCase() })}
                    className="rounded-lg border border-border bg-input/50 px-2 py-1 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <h3 className="font-semibold">{editor.name}</h3>
                )}
              </div>
              <button onClick={() => !saving && setEditor(null)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex gap-1">
              {["compose", "env"].map((t) => (
                <button
                  key={t}
                  onClick={() => setEditor({ ...editor, tab: t })}
                  className={`rounded-lg px-3 py-1 text-xs font-medium ${editor.tab === t ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {t === "compose" ? "compose.yaml" : ".env"}
                </button>
              ))}
            </div>

            {editor.tab === "compose" && !editor.loading && history.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                Earlier versions
                <Select value="" onChange={(e) => loadVersion(e.target.value)} className="rounded-lg border border-border bg-input/40 px-2 py-1 text-xs">
                  <option value="">Choose one to load…</option>
                  {history.map((h) => <option key={h.file} value={h.file}>{new Date(h.t).toLocaleString()} ({h.reason === "update" ? "before update" : "saved"})</option>)}
                </Select>
              </label>
            )}

            {editor.tab === "compose" && !editor.loading && (
              runImport === null ? (
                <button onClick={() => setRunImport("")} className="self-start text-xs text-primary hover:underline">Start from a docker run command</button>
              ) : (
                <div className="space-y-2 rounded-xl border border-border p-3">
                  <textarea
                    autoFocus
                    value={runImport}
                    onChange={(e) => setRunImport(e.target.value)}
                    placeholder="Paste a docker run command, for example: docker run -d --name app -p 8080:80 nginx"
                    className="h-24 w-full resize-none rounded-lg border border-border bg-input/40 p-2 font-mono text-xs outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  <div className="flex gap-2">
                    <button onClick={importRun} disabled={!runImport.trim()} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">Convert to compose</button>
                    <button onClick={() => setRunImport(null)} className="rounded-lg px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground">Cancel</button>
                  </div>
                  {editor.compose.trim() && <p className="text-[11px] text-muted-foreground">This replaces what is in the editor now.</p>}
                </div>
              )
            )}

            {editor.loading ? (
              <div className="flex h-64 items-center justify-center text-muted-foreground">
                <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…
              </div>
            ) : (
              <textarea
                spellCheck={false}
                value={editor.tab === "compose" ? editor.compose : editor.env}
                onChange={(e) => setEditor({ ...editor, [editor.tab]: e.target.value })}
                placeholder={editor.tab === "env" ? "KEY=value" : ""}
                className="min-h-[18rem] w-full flex-1 resize-none rounded-xl border border-border bg-zinc-950 p-4 font-mono text-xs text-emerald-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            )}

            {editorOutput && (
              <div>
                <div className="mb-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Terminal className="h-3 w-3" /> Output
                </div>
                <OutputPane text={editorOutput} running={saving} />
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button onClick={() => setEditor(null)} disabled={saving} className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
                Cancel
              </button>
              <button
                onClick={() => save(false)}
                disabled={saving || editor.loading}
                className="flex items-center gap-1.5 rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold hover:bg-secondary/80 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" /> Save
              </button>
              <button
                onClick={() => save(true)}
                disabled={saving || editor.loading}
                className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Rocket className="h-3.5 w-3.5" />}
                {editor.isNew ? "Create & Deploy" : "Save & Deploy"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

import React from "react"
import { FileCode, X, Save, Loader2, Rocket, Terminal } from "lucide-react"
import { Select } from "../Select"
import { OutputPane } from "../OutputPane"
import { glass } from "./styles"

export function StackEditor({ editor, setEditor, saving, history, runImport, setRunImport, editorOutput, loadVersion, importRun, save }) {
  return (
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
  )
}

import React, { useState, useEffect } from "react"
import { Search, X, Download, Loader2, Store } from "lucide-react"
import { authFetch, streamFetch } from "../lib/api"
import { glass } from "./UIHelpers"
import { useToast } from "./Toast"

const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("")
const ICON_BASE = "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg"

export function Apps({ isAdmin = false, onInstalled }) {
  const toast = useToast()
  const [templates, setTemplates] = useState([])
  const [query, setQuery] = useState("")
  const [revealed, setRevealed] = useState({})
  const [category, setCategory] = useState("All")
  const [selected, setSelected] = useState(null)
  const [values, setValues] = useState({})
  const [name, setName] = useState("")
  const [installing, setInstalling] = useState(false)
  const [output, setOutput] = useState("")

  useEffect(() => {
    authFetch("/api/apps/templates").then((r) => r.json()).then((d) => Array.isArray(d) && setTemplates(d)).catch(() => {})
  }, [])

  const missing = selected ? selected.fields.filter((f) => f.required && !String(values[f.key] ?? "").trim()).map((f) => f.label) : []
  const categories = ["All", ...new Set(templates.map((t) => t.category))]
  const shown = templates.filter(
    (t) => (category === "All" || t.category === category) && `${t.name} ${t.description}`.toLowerCase().includes(query.toLowerCase())
  )

  const open = (t) => {
    setSelected(t)
    setRevealed({})
    setName(t.id)
    setOutput("")
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone
    setValues(Object.fromEntries(t.fields.map((f) => [f.key, f.key === "TZ" && browserTz ? browserTz : f.default])))
  }

  const install = async () => {
    if (!isAdmin || !selected) return
    setInstalling(true)
    setOutput("")
    try {
      const r = await authFetch("/api/apps/render", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selected.id, values }),
      })
      const rendered = await r.json()
      if (!r.ok) throw new Error(rendered.message)

      const c = await authFetch("/api/stacks", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, compose: rendered.compose, env: rendered.env }),
      })
      const created = await c.json()
      if (!c.ok) throw new Error([created.message, created.details].filter(Boolean).join("\n"))

      const up = await streamFetch(`/api/stacks/${encodeURIComponent(name)}/up`, { method: "POST" }, (chunk) => setOutput((o) => o + chunk))
      if (!up.ok) throw new Error("Deploy failed — see output. The stack was created; fix it under Stacks.")
      toast.success(`${selected.name} installed`)
      if (onInstalled) onInstalled()
    } catch (err) {
      setOutput((o) => o + (o ? "\n" : "") + err.message)
      toast.error("Install did not finish")
    } finally {
      setInstalling(false)
    }
  }

  return (
    <div className="space-y-5 p-4 sm:p-6 md:p-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Store className="h-5 w-5 text-primary" />
          <h2 className="text-xl font-bold tracking-tight">App Store</h2>
        </div>
        <div className={`flex items-center gap-2 rounded-xl px-3 py-2 sm:w-72 ${glass}`}>
          <Search className="h-4 w-4 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search apps…" className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <button key={c} onClick={() => setCategory(c)} className={`rounded-full border px-3 py-1 text-xs font-medium ${category === c ? "border-primary/30 bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((t) => (
          <button key={t.id} onClick={() => open(t)} className={`flex flex-col gap-3 rounded-2xl p-4 text-left transition-colors hover:bg-secondary/20 ${glass}`}>
            <div className="flex items-center gap-3">
              <img src={`${ICON_BASE}/${t.icon}.svg`} alt="" className="h-9 w-9 rounded-lg" onError={(e) => { e.currentTarget.style.visibility = "hidden" }} />
              <div>
                <p className="font-semibold">{t.name}</p>
                <p className="text-[11px] text-muted-foreground">{t.category}</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{t.description}</p>
          </button>
        ))}
        {shown.length === 0 && <p className="col-span-full p-8 text-center text-sm text-muted-foreground">No apps match.</p>}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !installing && setSelected(null)} />
          <div className={`relative flex max-h-[90vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-2xl p-5 ${glass}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Install {selected.name}</h3>
              <button onClick={() => !installing && setSelected(null)} className="text-muted-foreground hover:text-foreground"><X className="h-5 w-5" /></button>
            </div>
            <p className="text-sm text-muted-foreground">{selected.description}</p>

            <label className="block text-xs font-medium text-muted-foreground">
              Stack name
              <input value={name} onChange={(e) => setName(e.target.value.toLowerCase())} className="mt-1 w-full rounded-lg border border-border bg-input/40 px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-primary/30" />
            </label>
            {selected.fields.map((f) => (
              <label key={f.key} className="block text-xs font-medium text-muted-foreground">
                {f.label}{f.required && <span className="text-destructive"> *</span>}
                <span className="mt-1 flex gap-2">
                  <input type={f.secret && !revealed[f.key] ? "password" : "text"} autoComplete="new-password" value={values[f.key] ?? ""} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} className="w-full min-w-0 rounded-lg border border-border bg-input/40 px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-primary/30" />
                  {f.secret && <button type="button" onClick={() => setRevealed({ ...revealed, [f.key]: !revealed[f.key] })} className="shrink-0 rounded-lg border border-border px-2.5 text-[11px] text-muted-foreground hover:text-foreground">{revealed[f.key] ? "Hide" : "Show"}</button>}
                  {f.generate && <button type="button" onClick={() => { setValues({ ...values, [f.key]: randomHex() }); setRevealed({ ...revealed, [f.key]: true }) }} className="shrink-0 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-[11px] font-medium text-primary">Generate</button>}
                </span>
                {f.help && <span className="mt-0.5 block text-[11px] font-normal">{f.help}</span>}
              </label>
            ))}

            {output && <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-black/70 p-3 font-mono text-[11px] text-emerald-400">{output}</pre>}

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button onClick={() => setSelected(null)} disabled={installing} className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">Close</button>
              <button onClick={install} disabled={!isAdmin || installing || !name || !!missing.length} title={!isAdmin ? "Admin access required" : missing.length ? `Fill in: ${missing.join(", ")}` : undefined} className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
                {installing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Install
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

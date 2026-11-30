import React, { useState } from "react"
import { Select } from "../Select"
import { X, Plus, Trash2, Loader2 } from "lucide-react"
import { authFetch } from "../../lib/api"
import { useToast } from "../Toast"

const input = "w-full rounded-lg border border-border bg-input/40 px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()))

export function HomeConfig({ initial, onSaved }) {
  const toast = useToast()
  const [tab, setTab] = useState("bookmarks")
  const [groups, setGroups] = useState(() => structuredClone(initial.groups))
  const [widgets, setWidgets] = useState(() => structuredClone(initial.widgets))
  const [monitors, setMonitors] = useState(() => structuredClone(initial.monitors))
  const [alerts, setAlerts] = useState(() => ({ failuresBeforeAlert: 2, ...structuredClone(initial.alerts || {}) }))
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const types = initial.widgetTypes || {}

  const patch = (setter, idx, change) => setter((list) => list.map((x, i) => (i === idx ? { ...x, ...change } : x)))

  const save = async () => {
    setSaving(true)
    try {
      const res = await authFetch("/api/homepage", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groups, widgets, monitors, alerts }),
      })
      if (!res.ok) throw new Error("Save failed")
      toast.success("Saved")
      onSaved()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const testAlert = async () => {
    setTesting(true)
    try {
      const res = await authFetch("/api/homepage/alerts/test", { method: "POST" })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.message || "Test failed")
      for (const r of d.results) (r.ok ? toast.success(`${r.channel}: sent`) : toast.error(`${r.channel}: ${r.error}`))
    } catch (err) {
      toast.error(err.message)
    } finally {
      setTesting(false)
    }
  }
  const setA = (change) => setAlerts((a) => ({ ...a, ...change }))
  const secretField = (key, label, placeholder) => (
    <label className="block space-y-1 text-xs text-muted-foreground">
      {label}
      <input className={`${input} font-mono`} type="password" value={alerts[key] ?? ""} onChange={(e) => setA({ [key]: e.target.value })}
        placeholder={alerts[`${key}Set`] ? "Saved. Leave blank to keep." : placeholder} />
    </label>
  )
  const textField = (key, label, placeholder) => (
    <label className="block space-y-1 text-xs text-muted-foreground">
      {label}
      <input className={`${input} font-mono`} value={alerts[key] ?? ""} onChange={(e) => setA({ [key]: e.target.value })} placeholder={placeholder} />
    </label>
  )

  const detected = initial.detected || []
  const detectedTypes = new Set(detected.map((d) => d.type))

  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold">Overview</h2>
          <p className="mt-1 text-sm text-muted-foreground">What shows on Home besides your apps: links, uptime checks and live numbers from your apps. The Activity list on Home uses the keys you add under Widgets.</p>
        </div>
        <div className="flex gap-1">
          {["bookmarks", "widgets", "monitors", "alerts"].map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3 py-1 text-xs font-medium capitalize ${tab === t ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}>{t}</button>
          ))}
        </div>

        <div className="space-y-3">
          {tab === "bookmarks" && (
            <>
              {groups.map((g, gi) => (
                <div key={g.id} className="space-y-2 rounded-xl border border-border p-3">
                  <div className="flex gap-2">
                    <input className={input} placeholder="Group name" value={g.name} onChange={(e) => patch(setGroups, gi, { name: e.target.value })} />
                    <button onClick={() => setGroups(groups.filter((_, i) => i !== gi))} className="text-muted-foreground hover:text-rose-400"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  {g.bookmarks.map((b, bi) => (
                    <div key={b.id} className="flex gap-2">
                      <input className={input} placeholder="Name" value={b.name} onChange={(e) => patch(setGroups, gi, { bookmarks: g.bookmarks.map((x, i) => (i === bi ? { ...x, name: e.target.value } : x)) })} />
                      <input className={`${input} font-mono`} placeholder="https://…" value={b.url} onChange={(e) => patch(setGroups, gi, { bookmarks: g.bookmarks.map((x, i) => (i === bi ? { ...x, url: e.target.value } : x)) })} />
                      <button onClick={() => patch(setGroups, gi, { bookmarks: g.bookmarks.filter((_, i) => i !== bi) })} className="text-muted-foreground hover:text-rose-400"><X className="h-4 w-4" /></button>
                    </div>
                  ))}
                  <button onClick={() => patch(setGroups, gi, { bookmarks: [...g.bookmarks, { id: uid(), name: "", url: "" }] })} className="flex items-center gap-1 text-xs text-primary"><Plus className="h-3 w-3" /> Bookmark</button>
                </div>
              ))}
              <button onClick={() => setGroups([...groups, { id: uid(), name: "", bookmarks: [] }])} className="flex items-center gap-1 text-xs font-medium text-primary"><Plus className="h-3.5 w-3.5" /> Group</button>
            </>
          )}

          {tab === "widgets" && (
            <>
              {widgets.map((w, wi) => {
                const t = types[w.type]
                return (
                  <div key={w.id} className="space-y-2 rounded-xl border border-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{t?.label || w.type}</span>
                      <button onClick={() => setWidgets(widgets.filter((_, i) => i !== wi))} className="text-muted-foreground hover:text-rose-400"><Trash2 className="h-4 w-4" /></button>
                    </div>
                    <input className={input} placeholder="Display name" value={w.name} onChange={(e) => patch(setWidgets, wi, { name: e.target.value })} />
                    {(t?.fields || []).map((f) => (
                      <input
                        key={f.key} className={`${input} font-mono`} type={f.secret ? "password" : "text"}
                        placeholder={f.secret && w[`${f.key}Set`] ? `${f.label} (saved — leave blank to keep)` : f.placeholder || f.label}
                        value={w[f.key] ?? ""} onChange={(e) => patch(setWidgets, wi, { [f.key]: e.target.value })}
                      />
                    ))}
                  </div>
                )
              })}
              {detected.filter((d) => !widgets.some((w) => w.type === d.type)).length > 0 && (
                <p className="text-xs text-muted-foreground">Running on this server and ready for a key: add one to show its activity on Home.</p>
              )}
              <div className="flex flex-wrap gap-2">
                {Object.entries(types).sort(([a], [b]) => Number(detectedTypes.has(b)) - Number(detectedTypes.has(a))).map(([key, t]) => (
                  <button key={key} onClick={() => setWidgets([...widgets, { id: uid(), type: key, name: t.label, url: "" }])}
                    className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs hover:bg-secondary/40 ${detectedTypes.has(key) ? "border-primary/40 text-primary" : "border-border"}`}>
                    <Plus className="h-3 w-3" /> {t.label}{detectedTypes.has(key) ? " (running)" : ""}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">Use http://127.0.0.1:&lt;port&gt; for apps on this server. Keys stay on the server and are never sent back to the browser.</p>
            </>
          )}

          {tab === "monitors" && (
            <>
              {monitors.map((m, mi) => (
                <div key={m.id} className="grid grid-cols-12 gap-2">
                  <input className={`${input} col-span-3`} placeholder="Name" value={m.name} onChange={(e) => patch(setMonitors, mi, { name: e.target.value })} />
                  <Select className={`${input} col-span-2`} value={m.kind} onChange={(e) => patch(setMonitors, mi, { kind: e.target.value })}>
                    <option value="http">HTTP</option><option value="tcp">TCP</option><option value="docker">Container</option>
                  </Select>
                  <input className={`${input} col-span-4 font-mono`} placeholder={m.kind === "http" ? "https://…" : m.kind === "tcp" ? "host:port" : "container name"} value={m.target} onChange={(e) => patch(setMonitors, mi, { target: e.target.value })} />
                  <input className={`${input} col-span-2`} type="number" min="15" title="Interval (seconds)" value={m.intervalSec} onChange={(e) => patch(setMonitors, mi, { intervalSec: e.target.value })} />
                  <button onClick={() => setMonitors(monitors.filter((_, i) => i !== mi))} className="col-span-1 text-muted-foreground hover:text-rose-400"><Trash2 className="mx-auto h-4 w-4" /></button>
                </div>
              ))}
              <button onClick={() => setMonitors([...monitors, { id: uid(), name: "", kind: "http", target: "", intervalSec: 60 }])} className="flex items-center gap-1 text-xs font-medium text-primary"><Plus className="h-3.5 w-3.5" /> Monitor</button>
            </>
          )}

          {tab === "alerts" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Get a message when a monitor stays down, and again when it recovers. Set up any of these. Save, then press Send test.</p>
              <label className="flex items-center gap-2 text-sm">
                Alert after
                <input className={`${input} w-16`} type="number" min="1" max="10" value={alerts.failuresBeforeAlert} onChange={(e) => setA({ failuresBeforeAlert: e.target.value })} />
                failed checks in a row
              </label>
              <fieldset className="space-y-2 rounded-xl border border-border p-3">
                <legend className="px-1 text-sm font-semibold">Telegram</legend>
                {secretField("telegramToken", "Bot token", "123456:ABC… from @BotFather")}
                {textField("telegramChatId", "Chat ID", "e.g. 123456789")}
              </fieldset>
              <fieldset className="space-y-2 rounded-xl border border-border p-3">
                <legend className="px-1 text-sm font-semibold">Home Assistant notification</legend>
                {textField("haUrl", "Home Assistant URL", "http://127.0.0.1:8123")}
                {secretField("haToken", "Long-lived access token", "")}
                {textField("haService", "Notify service", "notify.mobile_app_your_phone")}
              </fieldset>
              <fieldset className="space-y-2 rounded-xl border border-border p-3">
                <legend className="px-1 text-sm font-semibold">Webhook (Discord, Slack, ntfy…)</legend>
                {secretField("webhookUrl", "Webhook URL", "https://…")}
              </fieldset>
              <button onClick={testAlert} disabled={testing} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-50">
                {testing && <Loader2 className="h-4 w-4 animate-spin" />} Send test
              </button>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <button onClick={save} disabled={saving} className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save
          </button>
        </div>
      </div>
    </div>
  )
}

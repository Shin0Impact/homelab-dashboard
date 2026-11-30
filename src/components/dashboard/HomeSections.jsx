import React, { useEffect, useState, useCallback } from "react"
import { swapHost } from "../../lib/homeNetwork"
import { Settings2, ExternalLink, Bookmark as BookmarkIcon } from "lucide-react"
import { authFetch } from "../../lib/api"
import { glass } from "../UIHelpers"

function WidgetCard({ widget }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const r = await authFetch(`/api/widgets/${widget.id}/data`)
        const d = await r.json()
        if (alive) setData(d)
      } catch {
        if (alive) setData({ ok: false, error: "unreachable" })
      }
    }
    load()
    const t = setInterval(load, 20000)
    return () => { alive = false; clearInterval(t) }
  }, [widget.id])

  return (
    <div className={`min-w-[220px] flex-1 rounded-xl p-3 ${glass}`}>
      <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{widget.name}</p>
      {!data ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : !data.ok ? (
        <p className="text-xs text-rose-400" title={data.error}>Unavailable: {data.error}</p>
      ) : (
        <div className="flex gap-4">
          {data.items.map((i) => (
            <div key={i.label} className="min-w-0">
              <p className="truncate text-sm font-semibold">{i.value}</p>
              <p className="text-[10px] text-muted-foreground">{i.label}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Spark({ history = [] }) {
  return (
    <div className="flex h-4 items-end gap-px">
      {history.map((v, i) => (
        <span key={i} className={`w-[3px] rounded-sm ${v ? "bg-emerald-500" : "bg-rose-500"}`} style={{ height: v ? "100%" : "55%" }} />
      ))}
    </div>
  )
}

export function HomeSections({ isAdmin, onNavigate }) {
  const [home, setHome] = useState(null)

  const load = useCallback(async () => {
    try {
      const r = await authFetch("/api/homepage")
      if (r.ok) setHome(await r.json())
    } catch { /* keep last */ }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 15000)
    return () => clearInterval(t)
  }, [load])

  if (!home) return null

  const groups = home.groups
  const cards = home.widgets.filter((w) => w.card !== false)
  const empty = !cards.length && !home.monitors.length && !groups.length
  if (empty && !isAdmin) return null
  if (empty) {
    return (
      <p className="text-xs text-muted-foreground">
        Add bookmarks, uptime checks and widgets to this page in{" "}
        <button onClick={() => onNavigate?.("settings", "overview")} className="text-primary hover:underline">Settings</button>.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-muted-foreground">Overview</h3>
        {isAdmin && onNavigate && (
          <button onClick={() => onNavigate("settings", "overview")} className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground">
            <Settings2 className="h-3.5 w-3.5" /> Edit in Settings
          </button>
        )}
      </div>

      {cards.length > 0 && <div className="flex flex-wrap gap-2.5">{cards.map((w) => <WidgetCard key={w.id} widget={w} />)}</div>}

      {home.monitors.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 min-[560px]:grid-cols-2 xl:grid-cols-3">
          {home.monitors.map((m) => {
            const u = home.uptime?.[m.id]
            return (
              <div key={m.id} className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 ${glass}`}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${u?.up == null ? "bg-muted-foreground" : u.up ? "bg-emerald-500" : "bg-rose-500"}`} />
                    <span className="truncate text-sm font-medium">{m.name}</span>
                  </div>
                  <p className="truncate text-[11px] text-muted-foreground" title={u?.info}>
                    {u?.up == null ? "Waiting…" : `${u.info}${u.ms ? ` · ${u.ms} ms` : ""}`}{u?.uptimePct != null ? ` · ${u.uptimePct}%` : ""}
                  </p>
                </div>
                <Spark history={u?.history} />
              </div>
            )
          })}
        </div>
      )}

      {groups.filter((g) => g.bookmarks.length).map((g) => (
        <div key={g.id} className="space-y-2">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            <BookmarkIcon className="h-3 w-3" /> {g.name}
          </p>
          <div className="grid grid-cols-2 gap-2 min-[560px]:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {g.bookmarks.map((b) => (
              <a key={b.id} href={swapHost(b.url)} target="_blank" rel="noreferrer" title={b.description || b.url}
                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm transition-colors hover:bg-secondary/30 ${glass}`}>
                <span className="truncate">{b.name}</span>
                <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
              </a>
            ))}
          </div>
        </div>
      ))}

    </div>
  )
}

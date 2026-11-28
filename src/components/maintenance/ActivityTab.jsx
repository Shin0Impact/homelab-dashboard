import React, { useEffect, useState, useCallback } from "react"
import { Search, ShieldAlert } from "lucide-react"
import { authFetch } from "../../lib/api"

const when = (t) => new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })

export function ActivityTab() {
  const [rows, setRows] = useState([])
  const [q, setQ] = useState("")
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async (before) => {
    setLoading(true)
    try {
      const url = `/api/activity?limit=50${before ? `&before=${before}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`
      const res = await authFetch(url)
      const list = res.ok ? await res.json() : []
      setRows((prev) => (before ? [...prev, ...list] : list))
      setMore(list.length === 50)
    } finally {
      setLoading(false)
    }
  }, [q])

  useEffect(() => {
    const t = setTimeout(() => load(), 250)
    return () => clearTimeout(t)
  }, [load])

  return (
    <div className="space-y-4">
      <label className="flex max-w-sm items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm">
        <Search className="h-4 w-4 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search activity" aria-label="Search activity" className="w-full bg-transparent outline-none placeholder:text-muted-foreground" />
      </label>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {rows.map((e, i) => (
          <div key={`${e.t}-${i}`} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 border-b border-border px-4 py-2.5 text-sm last:border-0">
            <span className="w-32 shrink-0 text-muted-foreground">{when(e.t)}</span>
            <span className="w-28 shrink-0 truncate font-medium">{e.user}</span>
            <span className={`min-w-0 flex-1 ${e.failed ? "text-destructive" : ""}`}>
              {e.failed && <ShieldAlert className="mr-1.5 inline h-4 w-4" />}{e.text}
            </span>
            <span className="text-xs text-muted-foreground">{e.ip?.replace("::ffff:", "")}</span>
          </div>
        ))}
        {!loading && rows.length === 0 && <p className="p-6 text-sm text-muted-foreground">Nothing recorded yet. Changes made from now on appear here.</p>}
      </div>
      {more && <button onClick={() => load(rows.at(-1)?.t)} disabled={loading} className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-secondary">Show older</button>}
    </div>
  )
}

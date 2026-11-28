import React, { useEffect, useState } from "react"
import { authFetch } from "../lib/api"

const mb = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : `${Math.round(b / 1048576)} MB`)
const rate = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB/s` : b >= 1024 ? `${Math.round(b / 1024)} KB/s` : b > 0 ? `${Math.round(b)} B/s` : "0")

// Which containers are using the most CPU and memory right now.
export function ContainerUsage() {
  const [rows, setRows] = useState([])
  const [sort, setSort] = useState("cpu")
  const [open, setOpen] = useState(true)

  useEffect(() => {
    if (!open) return
    let live = true
    const load = async () => {
      try {
        const res = await authFetch("/api/containers-stats")
        if (res.ok && live) setRows(await res.json())
      } catch { /* keep last */ }
    }
    load()
    const t = setInterval(load, 5000)
    return () => { live = false; clearInterval(t) }
  }, [open])

  const sorted = [...rows].sort((a, b) => (sort === "cpu" ? b.cpu - a.cpu : sort === "mem" ? b.memBytes - a.memBytes : b.rxRate + b.txRate - (a.rxRate + a.txRate)))
  const maxCpu = Math.max(100, ...rows.map((r) => r.cpu))
  const totalMem = rows.reduce((s, r) => s + r.memBytes, 0)

  return (
    <section className="rounded-xl border border-border bg-card" aria-label="Resource use">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="font-semibold">
          Resource use {rows.length > 0 && <span className="ml-1 text-sm font-normal text-muted-foreground">{rows.length} running, {mb(totalMem)} memory</span>}
        </button>
        {open && (
          <div className="flex gap-1 text-sm">
            {[["cpu", "CPU"], ["mem", "Memory"], ["net", "Network"]].map(([k, l]) => (
              <button key={k} onClick={() => setSort(k)} aria-pressed={sort === k} className={`rounded-lg px-2.5 py-1 ${sort === k ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
            ))}
          </div>
        )}
      </div>
      {open && (
        <div className="max-h-80 overflow-y-auto border-t border-border">
          {sorted.map((r) => (
            <div key={r.id} className="grid grid-cols-[1fr_5rem_5rem] items-center gap-x-3 gap-y-1 border-b border-border px-4 py-2 text-sm last:border-0 sm:grid-cols-[1fr_9rem_6rem_9rem]">
              <span className="truncate font-medium">{r.name}</span>
              <span className="flex items-center gap-2">
                <span className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-secondary sm:block"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (r.cpu / maxCpu) * 100)}%` }} /></span>
                <span className="num w-14 text-right">{r.cpu}%</span>
              </span>
              <span className="num text-right text-muted-foreground">{mb(r.memBytes)}</span>
              <span className="num hidden text-right text-xs text-muted-foreground sm:block">in {rate(r.rxRate)} / out {rate(r.txRate)}</span>
            </div>
          ))}
          {rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">Reading usage…</p>}
        </div>
      )}
    </section>
  )
}

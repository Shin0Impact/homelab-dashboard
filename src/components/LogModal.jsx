import React, { useEffect, useRef, useState } from "react"
import { Terminal, X, Pause, Play, Trash2 } from "lucide-react"
import { authFetch } from "../lib/api"

const MAX_CHARS = 400_000

// Live log follow: reads the chunked /logs/stream response until closed.
export function LogModal({ container, onClose }) {
  const [text, setText] = useState("")
  const [paused, setPaused] = useState(false)
  const [error, setError] = useState("")
  const [filter, setFilter] = useState("")
  const pausedRef = useRef(false)
  const bufferRef = useRef("")
  const boxRef = useRef(null)
  const stickRef = useRef(true)

  useEffect(() => {
    pausedRef.current = paused
    if (!paused && bufferRef.current) {
      setText((t) => (t + bufferRef.current).slice(-MAX_CHARS))
      bufferRef.current = ""
    }
  }, [paused])

  useEffect(() => {
    if (!container) return
    const ctrl = new AbortController()
    ;(async () => {
      try {
        const res = await authFetch(`/api/containers/${encodeURIComponent(container.id)}/logs/stream?tail=300`, { signal: ctrl.signal })
        if (!res.ok) {
          const j = await res.json().catch(() => ({}))
          throw new Error(j.message || `Request failed (${res.status})`)
        }
        if (!res.body) {
          setText(await res.text())
          return
        }
        const reader = res.body.getReader()
        const dec = new TextDecoder()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          const chunk = dec.decode(value, { stream: true })
          if (pausedRef.current) bufferRef.current += chunk
          else setText((t) => (t + chunk).slice(-MAX_CHARS))
        }
      } catch (err) {
        if (err.name !== "AbortError") setError(err.message)
      }
    })()
    return () => ctrl.abort()
  }, [container])

  useEffect(() => {
    const el = boxRef.current
    if (el && stickRef.current) el.scrollTop = el.scrollHeight
  }, [text])

  if (!container) return null

  const lines = filter
    ? text.split("\n").filter((l) => l.toLowerCase().includes(filter.toLowerCase())).join("\n")
    : text

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex h-[85vh] w-full max-w-5xl flex-col rounded-2xl border border-white/10 bg-card/90 shadow-2xl backdrop-blur-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 p-3">
          <div className="flex min-w-0 items-center gap-2">
            <Terminal className="h-5 w-5 shrink-0 text-primary" />
            <h3 className="truncate font-semibold">{container.name} — live logs</h3>
          </div>
          <div className="flex items-center gap-2">
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter…"
              className="w-32 rounded-lg border border-white/10 bg-input/40 px-2 py-1 text-xs outline-none sm:w-48"
            />
            <button onClick={() => setPaused((p) => !p)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-white/5 hover:text-foreground" title={paused ? "Resume" : "Pause"}>
              {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            </button>
            <button onClick={() => setText("")} className="rounded-lg p-1.5 text-muted-foreground hover:bg-white/5 hover:text-foreground" title="Clear">
              <Trash2 className="h-4 w-4" />
            </button>
            <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-white/5 hover:text-foreground">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div
          ref={boxRef}
          onScroll={(e) => {
            const el = e.currentTarget
            stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
          }}
          className="flex-1 overflow-y-auto rounded-b-2xl bg-black/60 p-4 font-mono text-xs leading-relaxed text-emerald-400/90"
        >
          {error ? <p className="text-rose-400">{error}</p> : <pre className="whitespace-pre-wrap break-all">{lines || "Waiting for output…"}</pre>}
        </div>
      </div>
    </div>
  )
}

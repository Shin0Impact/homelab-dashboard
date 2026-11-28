import React, { useEffect, useRef, useState } from "react"
import { Terminal as TermIcon, X } from "lucide-react"
import { Terminal } from "@xterm/xterm"
import { FitAddon } from "@xterm/addon-fit"
import "@xterm/xterm/css/xterm.css"
import { authFetch, DEMO_MODE } from "../lib/api"

export function TerminalModal({ container, onClose }) {
  const hostRef = useRef(null)
  const [status, setStatus] = useState("connecting")
  const [message, setMessage] = useState("")

  useEffect(() => {
    if (!container || DEMO_MODE) return
    let ws
    let disposed = false
    const term = new Terminal({
      cursorBlink: true, fontSize: 13, convertEol: false,
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      theme: { background: "#09090b" },
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(hostRef.current)
    fit.fit()

    ;(async () => {
      try {
        const res = await authFetch(`/api/containers/${encodeURIComponent(container.id)}/terminal-ticket`, { method: "POST" })
        const data = await res.json()
        if (!res.ok) throw new Error(data.message || "Cannot open terminal")
        if (disposed) return
        const proto = window.location.protocol === "https:" ? "wss" : "ws"
        ws = new WebSocket(`${proto}://${window.location.host}/api/terminal?ticket=${data.ticket}`)
        ws.onopen = () => {
          setStatus("open")
          ws.send(JSON.stringify({ type: "resize", cols: term.cols, rows: term.rows }))
          term.focus()
        }
        ws.onmessage = (e) => term.write(e.data)
        ws.onclose = () => !disposed && setStatus("closed")
        ws.onerror = () => { setStatus("error"); setMessage("Connection failed") }
        term.onData((d) => ws.readyState === 1 && ws.send(JSON.stringify({ type: "input", data: d })))
      } catch (err) {
        setStatus("error")
        setMessage(err.message)
      }
    })()

    const onResize = () => {
      fit.fit()
      if (ws?.readyState === 1) ws.send(JSON.stringify({ type: "resize", cols: term.cols, rows: term.rows }))
    }
    window.addEventListener("resize", onResize)
    return () => {
      disposed = true
      window.removeEventListener("resize", onResize)
      ws?.close()
      term.dispose()
    }
  }, [container])

  if (!container) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex h-[80vh] w-full max-w-5xl flex-col rounded-2xl border border-white/10 bg-card/90 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 p-3">
          <div className="flex items-center gap-2">
            <TermIcon className="h-5 w-5 text-primary" />
            <h3 className="font-semibold">{container.name} — shell</h3>
            <span className="text-xs text-muted-foreground">{status}</span>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-white/5 hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>
        {DEMO_MODE ? (
          <p className="p-6 text-sm text-muted-foreground">The terminal isn't available in the demo.</p>
        ) : (
          <>
            {message && <p className="px-4 pt-3 text-sm text-rose-400">{message}</p>}
            <div ref={hostRef} className="min-h-0 flex-1 overflow-hidden rounded-b-2xl bg-[#09090b] p-2" />
          </>
        )}
      </div>
    </div>
  )
}

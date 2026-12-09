import React, { useEffect, useRef, useState } from "react"
import { useSelector } from "react-redux"
import { TriangleAlert, Clock } from "lucide-react"
import { authFetch } from "../../lib/api"
import { useToast } from "../Toast"

const stamp = (t) => (t ? new Date(t).toLocaleString([], { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" }) : "")

// The result of the server's own storage check script. Shows nothing while it says ok.
export function StorageAlert({ isAdmin }) {
  const on = useSelector((s) => s.settings.features?.storagecheck) === true
  const toast = useToast()
  const [r, setR] = useState(null)
  const last = useRef(null)

  useEffect(() => {
    if (!isAdmin || !on) return
    let live = true
    const load = async () => {
      try {
        const res = await authFetch("/api/storage-alert")
        if (!res.ok) return
        const d = await res.json()
        if (!live) return
        setR(d)
        if (last.current === "ok" && d.state === "problem") toast.error(d.message || "Storage problem")
        last.current = d.state
      } catch { /* keep the last answer */ }
    }
    load()
    const t = setInterval(load, 60000)
    return () => { live = false; clearInterval(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, on])

  if (!isAdmin || !on || !r || r.state === "ok") return null

  if (r.state === "problem") {
    return (
      <section role="alert" className="rounded-xl border border-destructive/50 bg-destructive/10 p-4" aria-label="Storage warning">
        <p className="flex items-center gap-2 font-semibold text-destructive"><TriangleAlert className="h-4 w-4" /> Storage problem</p>
        <p className="mt-2 text-sm">{r.message}</p>
        <p className="mt-2 text-xs text-muted-foreground">Checked {stamp(r.checkedAt)}</p>
      </section>
    )
  }

  return (
    <section role="status" className="rounded-xl border border-border bg-card p-4" aria-label="Storage check">
      <p className="flex items-center gap-2 font-medium"><Clock className="h-4 w-4 text-muted-foreground" /> Storage check is not running</p>
      <p className="mt-1 text-sm text-muted-foreground">{r.message}{r.checkedAt ? ` Last result: ${stamp(r.checkedAt)}.` : ""}</p>
    </section>
  )
}

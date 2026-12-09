import React, { useEffect, useRef, useState } from "react"
import { useSelector } from "react-redux"
import { HardDrive, TriangleAlert, CircleCheck } from "lucide-react"
import { authFetch } from "../../lib/api"
import { useToast } from "../Toast"
import { useConfirm } from "../ConfirmDialog"
import { OutputPane } from "../OutputPane"

const time = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })

// Warns when a drive that should be mounted is not, or an app is writing to the system disk
// because of it. Shows nothing unless an admin turned Drive watch on in Settings.
export function DriveWatch({ isAdmin }) {
  const on = useSelector((s) => s.settings.features?.mountwatch) === true
  const toast = useToast()
  const askConfirm = useConfirm()
  const [running, setRunning] = useState("")
  const [result, setResult] = useState("")
  const [r, setR] = useState(null)
  const [error, setError] = useState("")
  const bad = useRef(null)

  useEffect(() => {
    if (!isAdmin || !on) return
    let live = true
    const load = async () => {
      try {
        const res = await authFetch("/api/storage-watch")
        const d = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(d.message || "Check failed")
        if (!live) return
        setError("")
        setR(d)
        const now = d.problems.length > 0
        if (bad.current === false && now) toast.error(d.problems[0])
        bad.current = now
      } catch (e) {
        if (live) setError(e.message)
      }
    }
    load()
    const t = setInterval(load, 60000)
    return () => { live = false; clearInterval(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, on])

  const remount = async (mp) => {
    const ok = await askConfirm({
      title: `Remount ${mp}?`,
      message: "The server will try to mount this drive now. If it works, restart any app that was writing to the system disk in the meantime, such as Frigate.",
      confirmLabel: "Remount",
    })
    if (!ok) return
    setRunning(mp)
    setResult("")
    try {
      const res = await authFetch("/api/remount", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mountpoint: mp }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.message || "Remount failed")
      setResult([d.output, d.error].filter(Boolean).join("\n") || (d.ok ? "Mounted." : "Failed."))
      if (d.ok) toast.success(`${mp} is mounted`)
      else toast.error(d.error || "The drive did not mount")
      const again = await authFetch("/api/storage-watch")
      if (again.ok) setR(await again.json())
    } catch (e) {
      toast.error(e.message)
      setResult(e.message)
    } finally {
      setRunning("")
    }
  }

  if (!isAdmin || !on) return null
  if (error) return <p className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">Drive watch could not check: {error}</p>
  if (!r) return null

  if (r.problems.length > 0) {
    return (
      <section role="alert" className="rounded-xl border border-destructive/50 bg-destructive/10 p-4" aria-label="Storage warning">
        <p className="flex items-center gap-2 font-semibold text-destructive"><TriangleAlert className="h-4 w-4" /> Storage problem</p>
        <ul className="mt-2 space-y-1 text-sm">
          {r.problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          {r.drives.filter((d) => !d.mounted).map((d) => (
            <button key={d.mountpoint} onClick={() => remount(d.mountpoint)} disabled={Boolean(running)}
              className="rounded-lg bg-destructive px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
              {running === d.mountpoint ? "Remounting..." : `Remount ${d.mountpoint}`}
            </button>
          ))}
        </div>
        {result && <OutputPane text={result} running={false} className="mt-3 max-h-40" />}
        <p className="mt-2 text-xs text-muted-foreground">Checked {time(r.checkedAt)}.</p>
        {!r.live && <p className="mt-1 text-xs text-muted-foreground">The server drive is shared without live updates, so a later unmount may be missed. Add rslave to the /:/hostfs line in compose.yaml.</p>}
      </section>
    )
  }

  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <CircleCheck className="h-4 w-4 text-chart-2" />
      {r.drives.length} drive{r.drives.length === 1 ? "" : "s"} mounted
      {r.frigate?.onDrive && <><HardDrive className="ml-2 h-4 w-4" /> Frigate records to {r.frigate.drive}</>}
      {r.frigate?.onSystemDisk && <span className="ml-2 text-foreground">Frigate records to the system disk ({r.frigate.source})</span>}
      <span className="ml-auto text-xs">checked {time(r.checkedAt)}{!r.live ? ", live updates off" : ""}</span>
    </p>
  )
}

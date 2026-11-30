import React, { useEffect, useState, useCallback } from "react"
import { RefreshCw, Pencil, Trash2, Check, X, Laptop, Power } from "lucide-react"
import { authFetch } from "../../lib/api"
import { StatusDot } from "../UIHelpers"
import { useConfirm } from "../ConfirmDialog"
import { useToast } from "../Toast"

const ago = (t) => {
  if (!t) return "unknown"
  const m = Math.round((Date.now() - t) / 60000)
  if (m < 60) return `${Math.max(1, m)} min ago`
  if (m < 2880) return `${Math.round(m / 60)} h ago`
  return `${Math.round(m / 1440)} days ago`
}

export function LanTab() {
  const askConfirm = useConfirm()
  const toast = useToast()
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(null) // { mac, name }
  const [showOffline, setShowOffline] = useState(false)

  const load = useCallback(async (refresh = false) => {
    setBusy(true)
    try {
      const res = await authFetch(`/api/network/lan${refresh ? "?refresh=1" : ""}`)
      if (res.ok) setData(await res.json())
      else setData({ devices: [], networks: [], error: "Could not scan the network." })
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 30000)
    return () => clearInterval(t)
  }, [load])

  const rename = async () => {
    await authFetch(`/api/network/lan/${editing.mac}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: editing.name }) })
    setEditing(null)
    load()
  }

  const wake = async (d) => {
    const res = await authFetch(`/api/network/lan/${d.mac}/wake`, { method: "POST" })
    if (res.ok) toast.success(`Wake signal sent to ${d.name || d.hostname || d.ip}. It can take a minute to appear.`)
    else toast.error("Could not send the wake signal")
  }

  const forget = async (d) => {
    if (!(await askConfirm({ title: "Forget this device?", message: `${d.name || d.hostname || d.ip} will disappear from the list until it shows up on the network again.`, confirmLabel: "Forget", danger: true }))) return
    await authFetch(`/api/network/lan/${d.mac}`, { method: "DELETE" })
    load()
  }

  if (!data) return <p className="p-8 text-sm text-muted-foreground">Scanning the network…</p>
  const online = data.devices.filter((d) => d.online)
  const list = showOffline ? data.devices : online

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Local network</h2>
          <p className="text-sm text-muted-foreground">
            {data.error || `${online.length} devices online${data.networks.length ? ` on ${data.networks.map((n) => `${n.iface} (${n.address}/${n.bits})`).join(", ")}` : ""}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input type="checkbox" checked={showOffline} onChange={(e) => setShowOffline(e.target.checked)} /> Show devices not seen now
          </label>
          <button onClick={() => load(true)} disabled={busy} aria-label="Scan again" className="rounded-lg border border-border p-2 hover:bg-secondary disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /></button>
        </div>
      </div>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        {list.map((d) => (
          <div key={d.mac} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-3 last:border-0">
            <Laptop className="h-5 w-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              {editing?.mac === d.mac ? (
                <div className="flex items-center gap-1.5">
                  <input autoFocus value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && rename()} placeholder="Name this device" className="w-56 rounded-lg border border-border bg-input/50 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
                  <button onClick={rename} aria-label="Save name" className="rounded p-1 text-primary hover:bg-secondary"><Check className="h-4 w-4" /></button>
                  <button onClick={() => setEditing(null)} aria-label="Cancel" className="rounded p-1 text-muted-foreground hover:bg-secondary"><X className="h-4 w-4" /></button>
                </div>
              ) : (
                <p className="truncate font-medium">
                  {d.name || d.hostname || "Unnamed device"}
                  {d.isNew && <span className="ml-2 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-normal text-primary">new</span>}
                </p>
              )}
              <p className="truncate font-mono text-xs text-muted-foreground">{d.ip}, {d.mac}{d.random ? ", private address" : ""}{d.name && d.hostname ? `, ${d.hostname}` : ""}</p>
            </div>
            <span className="flex items-center gap-2 text-sm text-muted-foreground"><StatusDot online={d.online} />{d.online ? "online" : `last seen ${ago(d.last)}`}</span>
            <div className="flex gap-1">
              {!d.online && <button onClick={() => wake(d)} aria-label="Wake" title="Send a Wake-on-LAN signal" className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"><Power className="h-4 w-4" /></button>}
              <button onClick={() => setEditing({ mac: d.mac, name: d.name })} aria-label="Rename" className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"><Pencil className="h-4 w-4" /></button>
              <button onClick={() => forget(d)} aria-label="Forget" className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
        {list.length === 0 && <p className="p-6 text-sm text-muted-foreground">{data.error || "No devices found yet."}</p>}
      </section>

      <p className="text-xs text-muted-foreground">
        Devices are found by asking every address on the network and reading the results, so a device that is asleep or blocks all traffic can be missed. Phones with a private address show a different one on each Wi-Fi network, so name them once and they stay recognisable here. The power button sends a Wake-on-LAN signal to a device that is off, if it has that turned on.
      </p>
    </div>
  )
}

import React, { useCallback, useEffect, useRef, useState } from "react"
import { Terminal as TermIcon, Plus, Trash2, Server, Unplug } from "lucide-react"
import { Terminal } from "@xterm/xterm"
import { FitAddon } from "@xterm/addon-fit"
import "@xterm/xterm/css/xterm.css"
import { authFetch, DEMO_MODE } from "../lib/api"
import { glass } from "./UIHelpers"
import { useToast } from "./Toast"
import { ServerKeyPanel } from "./ssh/ServerKeyPanel"

const field = "mt-1 w-full rounded-lg border border-border bg-input/40 px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-primary/30"
const KEYS = [
  ["Esc", "\x1b"], ["Tab", "\t"], ["↑", "\x1b[A"], ["↓", "\x1b[B"], ["←", "\x1b[D"], ["→", "\x1b[C"], ["|", "|"], ["~", "~"], ["/", "/"], ["-", "-"],
]
const BLANK = { name: "", host: "127.0.0.1", port: "22", username: "", authType: "password", password: "", privateKey: "", passphrase: "", save: true }

function Session({ target, onExit }) {
  const hostRef = useRef(null)
  const sendRef = useRef(() => {})
  const ctrlRef = useRef(false)
  const [state, setState] = useState("connecting")
  const [message, setMessage] = useState("")
  const [ctrl, setCtrl] = useState(false)

  useEffect(() => {
    let ws
    let disposed = false
    const term = new Terminal({
      cursorBlink: true, fontSize: 13,
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      theme: { background: "#09090b" },
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(hostRef.current)
    fit.fit()

    ;(async () => {
      try {
        const res = await authFetch("/api/ssh/ticket", { method: "POST" })
        const data = await res.json()
        if (!res.ok) throw new Error(data.message || "Cannot open SSH")
        if (disposed) return
        const proto = window.location.protocol === "https:" ? "wss" : "ws"
        ws = new WebSocket(`${proto}://${window.location.host}/api/ssh?ticket=${data.ticket}`)
        const send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o))
        sendRef.current = (d) => send({ type: "input", data: d })
        ws.onopen = () => send({ type: "connect", ...target, cols: term.cols, rows: term.rows })
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data)
          if (m.type === "data") term.write(m.data)
          else if (m.type === "status") {
            setState(m.state)
            setMessage(m.message || "")
            if (m.state === "ready") term.focus()
          }
        }
        ws.onclose = () => !disposed && setState((s) => (s === "ready" || s === "connecting" ? "closed" : s))
        ws.onerror = () => { setState("error"); setMessage("Could not reach the dashboard server.") }
        term.onData((d) => {
          if (ctrlRef.current && d.length === 1) {
            ctrlRef.current = false
            setCtrl(false)
            const c = d.toUpperCase().charCodeAt(0)
            if (c >= 64 && c <= 95) d = String.fromCharCode(c - 64)
          }
          send({ type: "input", data: d })
        })
        term.onResize(({ cols, rows }) => send({ type: "resize", cols, rows }))
      } catch (err) {
        setState("error")
        setMessage(err.message)
      }
    })()

    const onResize = () => fit.fit()
    window.addEventListener("resize", onResize)
    return () => {
      disposed = true
      window.removeEventListener("resize", onResize)
      ws?.close()
      term.dispose()
    }
  }, [target])

  const live = state === "ready"
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <TermIcon className="h-4 w-4 text-primary" />
        <p className="font-mono text-sm">{target.username}@{target.host}{target.port !== 22 ? `:${target.port}` : ""}</p>
        <span className={`text-xs ${live ? "text-chart-2" : state === "connecting" ? "text-muted-foreground" : "text-destructive"}`}>
          {live ? "Connected" : state === "connecting" ? "Connecting…" : state === "closed" ? "Disconnected" : "Not connected"}
        </span>
        <button onClick={onExit} className="ml-auto flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
          <Unplug className="h-3.5 w-3.5" /> {live || state === "connecting" ? "Disconnect" : "Back"}
        </button>
      </div>
      {message && state !== "ready" && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive">
          {message}
          {state === "changed" && (
            <button
              onClick={async () => { await authFetch("/api/ssh/forget-key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ host: target.host, port: target.port }) }); onExit() }}
              className="mt-2 block rounded-lg border border-destructive/40 px-3 py-1.5 font-medium"
            >
              I reinstalled it: forget the old key
            </button>
          )}
        </p>
      )}
      <div ref={hostRef} className="h-[60dvh] min-h-[320px] overflow-hidden rounded-xl bg-[#09090b] p-2 md:h-[68vh]" />
      <div className="flex gap-1.5 overflow-x-auto pb-1 md:hidden" aria-label="Extra keys">
        <button onClick={() => { ctrlRef.current = !ctrlRef.current; setCtrl(ctrlRef.current) }} aria-pressed={ctrl} className={`shrink-0 rounded-lg border px-3 py-1.5 font-mono text-xs ${ctrl ? "border-primary bg-primary/15 text-primary" : "border-border"}`}>Ctrl</button>
        {KEYS.map(([label, seq]) => (
          <button key={label} onClick={() => sendRef.current(seq)} className="shrink-0 rounded-lg border border-border px-3 py-1.5 font-mono text-xs">{label}</button>
        ))}
      </div>
    </div>
  )
}

export default function Ssh({ isAdmin }) {
  const toast = useToast()
  const [hosts, setHosts] = useState([])
  const [form, setForm] = useState(BLANK)
  const [keyConfig, setKeyConfig] = useState({ serverKey: false, source: null, publicKey: "" })
  const serverKey = keyConfig.serverKey
  const [adding, setAdding] = useState(false)
  const [target, setTarget] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await authFetch("/api/ssh/hosts")
      if (res.ok) setHosts(await res.json())
    } catch { /* leave as is */ }
  }, [])
  useEffect(() => { if (isAdmin && !DEMO_MODE) load() }, [isAdmin, load])
  const loadKey = useCallback(async () => {
    try { const d = await (await authFetch("/api/ssh/config")).json(); setKeyConfig({ serverKey: Boolean(d.serverKey), source: d.source, publicKey: d.publicKey || "" }) } catch { /* leave as is */ }
  }, [])
  useEffect(() => { if (isAdmin && !DEMO_MODE) loadKey() }, [isAdmin, loadKey])

  const persist = async (list) => {
    const res = await authFetch("/api/ssh/hosts", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hosts: list }) })
    const data = await res.json()
    if (!res.ok) throw new Error(data.message || "Could not save")
    setHosts(data)
  }

  if (!isAdmin) return <p className="p-8 text-sm text-muted-foreground">Only admins can open a terminal on the server.</p>
  if (DEMO_MODE) return <p className="p-8 text-sm text-muted-foreground">SSH is not available in the demo. On a real install, this page opens a terminal on your server.</p>

  const connect = async (f) => {
    if (f.save && adding) {
      try {
        const rec = { name: f.name, host: f.host, port: Number(f.port) || 22, username: f.username, authType: f.authType }
        const same = (h) => h.host === rec.host && h.port === rec.port && h.username === rec.username
        await persist([...hosts.filter((h) => !same(h)), rec])
      } catch (err) {
        toast.error(err.message)
        return
      }
    }
    setTarget({
      host: f.host.trim(), port: Number(f.port) || 22, username: f.username.trim(),
      ...(f.authType === "server" ? { useServerKey: true } : f.authType === "key" ? { privateKey: f.privateKey, passphrase: f.passphrase || undefined } : { password: f.password }),
    })
  }

  if (target) return <div className="p-4 sm:p-6 md:p-8"><Session target={target} onExit={() => { setTarget(null); setForm((f) => ({ ...f, password: "", privateKey: "", passphrase: "" })) }} /></div>

  const open = (h) => { setAdding(false); setForm({ ...BLANK, ...h, port: String(h.port), save: false }) }
  const needsSecret = form.authType === "server" ? false : form.authType === "key" ? !form.privateKey.trim() : !form.password
  const formVisible = adding || form.username

  return (
    <div className="space-y-5 p-4 sm:p-6 md:p-8">
      <p className="text-sm text-muted-foreground">A terminal on your server, or on any machine it can reach. Your password or key is used for this connection only and is never saved. The default address, 127.0.0.1, is this server.</p>

      <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3">
        {hosts.map((h) => (
          <div key={`${h.username}@${h.host}:${h.port}`} className={`flex items-center gap-3 rounded-2xl p-3 ${glass}`}>
            <button onClick={() => open(h)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary"><Server className="h-5 w-5" /></span>
              <span className="min-w-0"><span className="block truncate font-medium">{h.name}</span><span className="block truncate font-mono text-xs text-muted-foreground">{h.username}@{h.host}{h.port !== 22 ? `:${h.port}` : ""}</span></span>
            </button>
            <button aria-label={`Remove ${h.name}`} title="Remove" onClick={() => persist(hosts.filter((x) => x !== h)).catch((e) => toast.error(e.message))} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        <button onClick={() => { setAdding(true); setForm(BLANK) }} className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-border p-3 text-sm text-muted-foreground hover:text-foreground">
          <Plus className="h-4 w-4" /> New connection
        </button>
      </div>

      {!DEMO_MODE && <ServerKeyPanel config={keyConfig} onChange={loadKey} toast={toast} />}

      {formVisible && (
        <form onSubmit={(e) => { e.preventDefault(); connect(form) }} className={`space-y-3 rounded-2xl p-4 ${glass}`}>
          <div className="grid gap-3 sm:grid-cols-[1fr_6rem_1fr]">
            <label className="block text-xs font-medium text-muted-foreground">Address<input value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} className={field} required /></label>
            <label className="block text-xs font-medium text-muted-foreground">Port<input value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} inputMode="numeric" className={field} /></label>
            <label className="block text-xs font-medium text-muted-foreground">User name<input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} autoComplete="off" autoCapitalize="off" className={field} required /></label>
          </div>
          <div role="group" aria-label="Sign in with" className="flex w-fit rounded-full border border-border p-0.5 text-xs">
            {[["password", "Password"], ["key", "Private key"], ...(serverKey ? [["server", "Server key"]] : [])].map(([k, l]) => (
              <button type="button" key={k} onClick={() => setForm({ ...form, authType: k })} aria-pressed={form.authType === k} className={`rounded-full px-3 py-1.5 ${form.authType === k ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}>{l}</button>
            ))}
          </div>
          {form.authType === "server" ? (
            <p className="text-xs text-muted-foreground">Signs in with the key kept on the server. Nothing to type.</p>
          ) : form.authType === "password" ? (
            <label className="block text-xs font-medium text-muted-foreground">Password<input type="password" autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={field} /></label>
          ) : (
            <>
              <label className="block text-xs font-medium text-muted-foreground">Private key (paste the whole file)<textarea value={form.privateKey} onChange={(e) => setForm({ ...form, privateKey: e.target.value })} rows={4} spellCheck={false} className={field} /></label>
              <label className="block text-xs font-medium text-muted-foreground">Key passphrase, if it has one<input type="password" autoComplete="off" value={form.passphrase} onChange={(e) => setForm({ ...form, passphrase: e.target.value })} className={field} /></label>
            </>
          )}
          {adding && (
            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="block text-xs font-medium text-muted-foreground">Name this connection (optional)<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} /></label>
              <label className="flex items-center gap-2 pb-2 text-xs text-muted-foreground"><input type="checkbox" checked={form.save} onChange={(e) => setForm({ ...form, save: e.target.checked })} /> Remember the address and user</label>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setAdding(false); setForm(BLANK) }} className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">Cancel</button>
            <button type="submit" disabled={!form.host || !form.username || needsSecret} className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
              Connect
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

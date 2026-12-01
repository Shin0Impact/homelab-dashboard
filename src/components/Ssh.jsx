import React, { useCallback, useEffect, useRef, useState } from "react"
import { useSelector } from "react-redux"
import { Terminal as TermIcon, Plus, Trash2, Server, Unplug, Pencil, Check, Copy } from "lucide-react"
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

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement("textarea")
    ta.value = text
    ta.style.position = "fixed"
    ta.style.opacity = "0"
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand("copy")
    ta.remove()
    return ok
  }
}

// xterm.js has no touch selection. Hold a finger on a word to select it, drag to extend.
// The grid position of a touch comes from the size of the screen area divided by the cell count.
function enableTouchSelect(term) {
  const el = term.element
  const screen = el.querySelector(".xterm-screen")
  let timer = null
  let start = null
  let range = null
  let active = false
  const at = (t) => {
    const r = screen.getBoundingClientRect()
    const col = Math.min(Math.max(Math.floor((t.clientX - r.left) / (r.width / term.cols)), 0), term.cols - 1)
    const row = Math.min(Math.max(Math.floor((t.clientY - r.top) / (r.height / term.rows)), 0), term.rows - 1)
    return { col, row: row + term.buffer.active.viewportY }
  }
  const index = (p) => p.row * term.cols + p.col
  const show = (from, to) => term.select(from % term.cols, Math.floor(from / term.cols), to - from + 1)
  const wordAt = (p) => {
    const text = term.buffer.active.getLine(p.row)?.translateToString(false) || ""
    if (!text[p.col] || /\s/.test(text[p.col])) return [index(p), index(p)]
    let a = p.col
    let b = p.col
    while (a > 0 && /\S/.test(text[a - 1])) a--
    while (b < text.length - 1 && /\S/.test(text[b + 1])) b++
    const base = p.row * term.cols
    return [base + a, base + b]
  }
  const onStart = (e) => {
    if (e.touches.length !== 1) return
    start = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    clearTimeout(timer)
    timer = setTimeout(() => {
      active = true
      range = wordAt(at(e.touches[0]))
      show(range[0], range[1])
      navigator.vibrate?.(15)
    }, 450)
  }
  const onMove = (e) => {
    const t = e.touches[0]
    if (!active) {
      if (start && Math.hypot(t.clientX - start.x, t.clientY - start.y) > 10) clearTimeout(timer)
      return
    }
    e.preventDefault()
    const i = index(at(t))
    show(Math.min(range[0], i), Math.max(range[1], i))
  }
  const onEnd = (e) => {
    clearTimeout(timer)
    if (active) {
      active = false
      e.preventDefault()
    } else if (term.hasSelection() && start) {
      term.clearSelection()
    }
    start = null
  }
  el.addEventListener("touchstart", onStart, { passive: true })
  el.addEventListener("touchmove", onMove, { passive: false })
  el.addEventListener("touchend", onEnd, { passive: false })
  el.addEventListener("touchcancel", onEnd, { passive: false })
  el.addEventListener("contextmenu", (e) => e.preventDefault())
}

// On a phone the on-screen keyboard covers the bottom of the page. This follows the
// part of the screen that is still visible so the extra keys stay above the keyboard.
function useVisibleArea() {
  const [area, setArea] = useState(null)
  useEffect(() => {
    const vv = window.visualViewport
    const phone = window.matchMedia("(max-width: 767px)")
    const update = () => setArea(phone.matches && vv ? { height: vv.height, top: vv.offsetTop } : null)
    update()
    vv?.addEventListener("resize", update)
    vv?.addEventListener("scroll", update)
    phone.addEventListener("change", update)
    return () => { vv?.removeEventListener("resize", update); vv?.removeEventListener("scroll", update); phone.removeEventListener("change", update) }
  }, [])
  return area
}

function Session({ target, onExit }) {
  const area = useVisibleArea()
  const toast = useToast()
  const termRef = useRef(null)
  const [hasSel, setHasSel] = useState(false)
  const hostRef = useRef(null)
  const sendRef = useRef(() => {})
  const ctrlRef = useRef(false)
  const [state, setState] = useState("connecting")
  const [message, setMessage] = useState("")
  const [ctrl, setCtrl] = useState(false)
  const exitRef = useRef(onExit)
  exitRef.current = onExit

  // The phone's back button closes the terminal and returns to the server list.
  useEffect(() => {
    window.history.pushState({ sshTerminal: true }, "")
    let popped = false
    const onPop = () => { popped = true; exitRef.current() }
    window.addEventListener("popstate", onPop)
    return () => {
      window.removeEventListener("popstate", onPop)
      if (!popped && window.history.state?.sshTerminal) window.history.back()
    }
  }, [])

  // Tapping an extra key must not take focus from the terminal, or the keyboard closes.
  const keepFocus = (e) => e.preventDefault()
  const refocus = () => hostRef.current?.querySelector("textarea")?.focus()

  useEffect(() => {
    let ws
    let disposed = false
    const term = new Terminal({
      cursorBlink: true, fontSize: 13,
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      theme: { background: "#09090b", selectionBackground: "rgba(99, 102, 241, 0.55)" },
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(hostRef.current)
    fit.fit()
    termRef.current = term
    enableTouchSelect(term)
    term.onSelectionChange(() => setHasSel(term.hasSelection()))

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

    // Refit whenever the box changes size (window, keyboard, rotation).
    const ro = new ResizeObserver(() => { try { fit.fit() } catch { /* not visible yet */ } })
    ro.observe(hostRef.current)
    return () => {
      disposed = true
      ro.disconnect()
      ws?.close()
      termRef.current = null
      term.dispose()
    }
  }, [target])

  const copySelection = async () => {
    const term = termRef.current
    if (!term?.hasSelection()) return
    const ok = await copyToClipboard(term.getSelection())
    if (ok) {
      toast.success("Copied")
      term.clearSelection()
    } else toast.error("Could not copy")
  }

  const live = state === "ready"
  return (
    <div
      className={area ? "fixed inset-x-0 z-[60] flex flex-col gap-2 bg-background p-3" : "space-y-2"}
      style={area ? { top: area.top, height: area.height } : undefined}
    >
      <div className="flex flex-wrap items-center gap-3">
        <TermIcon className="h-4 w-4 text-primary" />
        <p className="font-mono text-sm">{target.username}@{target.host}{target.port !== 22 ? `:${target.port}` : ""}</p>
        <span className={`text-xs ${live ? "text-chart-2" : state === "connecting" ? "text-muted-foreground" : "text-destructive"}`}>
          {live ? "Connected" : state === "connecting" ? "Connecting…" : state === "closed" ? "Disconnected" : "Not connected"}
        </span>
        {hasSel && (
          <button onMouseDown={keepFocus} onClick={copySelection} className="ml-auto flex items-center gap-1.5 rounded-lg border border-primary bg-primary/15 px-3 py-1.5 text-xs font-medium text-primary">
            <Copy className="h-3.5 w-3.5" /> Copy selection
          </button>
        )}
        <button onClick={onExit} className={`${hasSel ? "" : "ml-auto "}flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground`}>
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
      <div ref={hostRef} className={`overflow-hidden rounded-xl bg-[#09090b] p-2 ${area ? "min-h-0 flex-1" : "h-[60dvh] min-h-[320px] md:h-[68vh]"}`} />
      <div onMouseDown={keepFocus} className="flex shrink-0 gap-1.5 overflow-x-auto pb-1 md:hidden" aria-label="Extra keys">
        <button onClick={() => { ctrlRef.current = !ctrlRef.current; setCtrl(ctrlRef.current); refocus() }} aria-pressed={ctrl} className={`shrink-0 rounded-lg border px-3 py-1.5 font-mono text-xs ${ctrl ? "border-primary bg-primary/15 text-primary" : "border-border"}`}>Ctrl</button>
        {KEYS.map(([label, seq]) => (
          <button key={label} onClick={() => { sendRef.current(seq); refocus() }} className="shrink-0 rounded-lg border border-border px-3 py-1.5 font-mono text-xs">{label}</button>
        ))}
      </div>
    </div>
  )
}

export default function Ssh({ isAdmin }) {
  const toast = useToast()
  const sshOn = useSelector((st) => st.settings.features?.ssh === true)
  const [hosts, setHosts] = useState([])
  const [form, setForm] = useState(BLANK)
  const [keyConfig, setKeyConfig] = useState({ serverKey: false, source: null, publicKey: "" })
  const serverKey = keyConfig.serverKey
  // mode: null (just the list), "connect" (asks for the secret), "edit" (one saved server), "add"
  const [mode, setMode] = useState(null)
  const [editIndex, setEditIndex] = useState(-1)
  const [editing, setEditing] = useState(false) // page-level edit: key, new connection, remove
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
  useEffect(() => { if (isAdmin && !DEMO_MODE && editing) loadKey() }, [isAdmin, editing, loadKey])
  // The server key is needed to offer it as a sign-in choice, even outside edit mode.
  useEffect(() => { if (isAdmin && !DEMO_MODE && (mode === "edit" || mode === "add")) loadKey() }, [isAdmin, mode, loadKey])

  const persist = async (list) => {
    const res = await authFetch("/api/ssh/hosts", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hosts: list }) })
    const data = await res.json()
    if (!res.ok) throw new Error(data.message || "Could not save")
    setHosts(data)
  }

  if (!isAdmin) return <p className="p-8 text-sm text-muted-foreground">Only admins can open a terminal on the server.</p>
  if (!sshOn) return <p className="p-8 text-sm text-muted-foreground">The SSH terminal is turned off. An admin can turn it on in Settings, Features.</p>
  if (DEMO_MODE) return <p className="p-8 text-sm text-muted-foreground">SSH is not available in the demo. On a real install, this page opens a terminal on your server.</p>

  const close = () => { setMode(null); setEditIndex(-1); setForm(BLANK) }
  const record = (f) => ({ name: f.name, host: f.host.trim(), port: Number(f.port) || 22, username: f.username.trim(), authType: f.authType })

  const start = (f) => setTarget({
    host: f.host.trim(), port: Number(f.port) || 22, username: f.username.trim(),
    ...(f.authType === "server" ? { useServerKey: true } : f.authType === "key" ? { privateKey: f.privateKey, passphrase: f.passphrase || undefined } : { password: f.password }),
  })

  const connectNew = async (f) => {
    if (f.save) {
      try {
        const rec = record(f)
        const same = (h) => h.host === rec.host && h.port === rec.port && h.username === rec.username
        await persist([...hosts.filter((h) => !same(h)), rec])
      } catch (err) {
        toast.error(err.message)
        return
      }
    }
    start(f)
  }

  const saveEdit = async () => {
    try {
      await persist(hosts.map((h, i) => (i === editIndex ? { ...h, ...record(form) } : h)))
      toast.success("Saved")
      close()
    } catch (err) { toast.error(err.message) }
  }

  const remove = async (i) => {
    try { await persist(hosts.filter((_, k) => k !== i)); if (i === editIndex) close() } catch (err) { toast.error(err.message) }
  }

  const choose = (h) => {
    const f = { ...BLANK, ...h, port: String(h.port), save: false }
    setForm(f)
    if (h.authType === "server") return start(f)
    setMode("connect")
  }
  const edit = (h, i) => { setEditIndex(i); setForm({ ...BLANK, ...h, port: String(h.port), save: false }); setMode("edit") }

  if (target) return <div className="p-4 sm:p-6 md:p-8"><Session target={target} onExit={() => { setTarget(null); close() }} /></div>

  const needsSecret = form.authType === "server" ? false : form.authType === "key" ? !form.privateKey.trim() : !form.password
  const full = mode === "edit" || mode === "add"
  const where = (h) => `${h.username}@${h.host}${h.port !== 22 ? `:${h.port}` : ""}`
  const pill = "inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-medium text-muted-foreground hover:text-foreground"

  return (
    <div className="space-y-5 p-4 sm:p-6 md:p-8">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">Pick a server to open a terminal. Passwords and keys are used for that connection only and are never saved.</p>
        <button onClick={() => { setEditing((v) => !v); close() }} aria-pressed={editing} className={`${pill} shrink-0 ${editing ? "border-primary text-primary" : ""}`}>
          {editing ? <Check className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />} {editing ? "Done" : "Edit"}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3">
        {hosts.map((h, i) => (
          <div key={`${where(h)}`} className={`flex items-center gap-2 rounded-2xl p-3 ${glass}`}>
            <button onClick={() => choose(h)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary"><Server className="h-5 w-5" /></span>
              <span className="min-w-0"><span className="block truncate font-medium">{h.name || h.host}</span><span className="block truncate font-mono text-xs text-muted-foreground">{where(h)}</span></span>
            </button>
            <button aria-label={`Edit ${h.name || h.host}`} title="Edit" onClick={() => edit(h, i)} className="rounded-lg p-2 text-muted-foreground hover:text-foreground"><Pencil className="h-4 w-4" /></button>
            {editing && <button aria-label={`Remove ${h.name || h.host}`} title="Remove" onClick={() => remove(i)} className="rounded-lg p-2 text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>}
          </div>
        ))}
        {(editing || hosts.length === 0) && (
          <button onClick={() => { setEditIndex(-1); setForm(BLANK); setMode("add") }} className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-border p-3 text-sm text-muted-foreground hover:text-foreground">
            <Plus className="h-4 w-4" /> New connection
          </button>
        )}
      </div>

      {editing && <ServerKeyPanel config={keyConfig} onChange={loadKey} toast={toast} />}

      {mode && (
        <form
          onSubmit={(e) => { e.preventDefault(); if (mode === "edit") saveEdit(); else if (mode === "add") connectNew(form); else start(form) }}
          className={`space-y-3 rounded-2xl p-4 ${glass}`}
        >
          {full ? (
            <>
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
              <label className="block text-xs font-medium text-muted-foreground">Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} /></label>
            </>
          ) : (
            <p className="font-mono text-sm">{where({ ...form, port: Number(form.port) || 22 })}</p>
          )}

          {mode === "add" || mode === "connect" ? (
            form.authType === "server" ? (
              <p className="text-xs text-muted-foreground">Signs in with the key kept on the server. Nothing to type.</p>
            ) : form.authType === "password" ? (
              <label className="block text-xs font-medium text-muted-foreground">Password<input type="password" autoComplete="off" autoFocus={mode === "connect"} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={field} /></label>
            ) : (
              <>
                <label className="block text-xs font-medium text-muted-foreground">Private key (paste the whole file)<textarea value={form.privateKey} onChange={(e) => setForm({ ...form, privateKey: e.target.value })} rows={4} spellCheck={false} className={field} /></label>
                <label className="block text-xs font-medium text-muted-foreground">Key passphrase, if it has one<input type="password" autoComplete="off" value={form.passphrase} onChange={(e) => setForm({ ...form, passphrase: e.target.value })} className={field} /></label>
              </>
            )
          ) : null}

          {mode === "add" && (
            <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={form.save} onChange={(e) => setForm({ ...form, save: e.target.checked })} /> Remember the address and user</label>
          )}

          <div className="flex justify-end gap-2">
            {mode === "edit" && <button type="button" onClick={() => remove(editIndex)} className="mr-auto inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-xs font-medium text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /> Remove</button>}
            <button type="button" onClick={close} className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">Cancel</button>
            <button type="submit" disabled={!form.host || !form.username || (mode !== "edit" && needsSecret)} className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
              {mode === "edit" ? "Save" : "Connect"}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

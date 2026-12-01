import React, { useState } from "react"
import { useSelector } from "react-redux"
import { KeyRound, Copy, Trash2, Loader2 } from "lucide-react"
import { authFetch } from "../../lib/api"
import { copyText } from "../../lib/clipboard"
import { glass } from "../UIHelpers"
import { toolBtn } from "../Toolbar"
import { useSystemInfo } from "../../lib/useSystemInfo"

const json = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
const field = "mt-1 block w-full rounded-xl border border-border bg-input/40 px-3 py-2 text-sm outline-none focus:border-primary/40"

// Make the key the server signs in with, and optionally put it on a server account
// by logging in once with that account's password (the password is not kept).
export function ServerKeyPanel({ config, onChange, toast }) {
  const [busy, setBusy] = useState(false)
  const [install, setInstall] = useState({ host: "127.0.0.1", port: "22", username: "", password: "" })
  const [done, setDone] = useState(false)
  const [local, setLocal] = useState("")
  const features = useSelector((st) => st.settings.features) || {}
  const { hostfsMount } = useSystemInfo(true)
  const canLocal = features.hostfs === true && features.hostfsWrite === true && hostfsMount === "rw"

  const call = async (fn, ok) => {
    setBusy(true)
    try {
      const res = await fn()
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || "Something went wrong")
      if (ok) toast.success(ok)
      await onChange()
      return true
    } catch (e) {
      toast.error(e.message)
      return false
    } finally { setBusy(false) }
  }

  return (
    <div className={`space-y-3 rounded-2xl p-4 ${glass}`}>
      <div className="flex items-center gap-2 text-sm font-medium"><KeyRound className="h-4 w-4 text-primary" /> Server key</div>
      {!config.serverKey ? (
        <>
          <p className="text-xs text-muted-foreground">Create a key the server keeps for itself, so you can sign in here without typing a password each time.</p>
          <button disabled={busy} onClick={() => call(() => authFetch("/api/ssh/server-key", { method: "POST" }), "Server key created")} className={toolBtn("soft")}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />} Create server key
          </button>
        </>
      ) : (
        <>
          {config.source === "env" ? (
            <p className="text-xs text-muted-foreground">The key comes from the app's environment (SSH_KEY_FILE). Nothing to set up here.</p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                {done ? "Done. Choose Server key when you connect." : "The key exists, but the server has to accept it. Add it to an account below (or on another machine with its password), or paste this line into that account's ~/.ssh/authorized_keys yourself."}
              </p>
              <div className="flex items-start gap-2">
                <code className="min-w-0 flex-1 break-all rounded-lg bg-secondary/60 p-2 font-mono text-[11px]">{config.publicKey}</code>
                <button aria-label="Copy public key" onClick={() => copyText(config.publicKey).then(() => toast.success("Copied"))} className="rounded-lg border border-border p-2 text-muted-foreground hover:text-foreground"><Copy className="h-4 w-4" /></button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  const ok = await call(() => authFetch("/api/ssh/server-key/install-local", json({ username: local.trim() })), "Key added to the account")
                  if (ok) setDone(true)
                }}
                className="flex flex-wrap items-end gap-2"
              >
                <label className="min-w-[10rem] flex-1 text-xs text-muted-foreground">Add it to an account on this server<input value={local} autoComplete="off" autoCapitalize="off" placeholder="user name" onChange={(e) => setLocal(e.target.value)} className={field} disabled={!canLocal} required /></label>
                <button type="submit" disabled={busy || !canLocal} className={toolBtn("primary")}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Add key</button>
                {!canLocal && <p className="basis-full text-xs text-muted-foreground">No password needed, but it has to write to the server drive. Turn on the System drive and changes to it in Settings, Features, and make sure the server drive is mounted read-write.</p>}
              </form>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  const ok = await call(() => authFetch("/api/ssh/server-key/install", json({ ...install, port: Number(install.port) || 22 })), "Key added to the account")
                  if (ok) { setDone(true); setInstall((i) => ({ ...i, password: "" })) }
                }}
                className="grid gap-2 sm:grid-cols-[1fr_5rem_1fr_1fr_auto] sm:items-end"
              >
                <label className="text-xs text-muted-foreground">Address<input value={install.host} onChange={(e) => setInstall({ ...install, host: e.target.value })} className={field} required /></label>
                <label className="text-xs text-muted-foreground">Port<input value={install.port} inputMode="numeric" onChange={(e) => setInstall({ ...install, port: e.target.value })} className={field} /></label>
                <label className="text-xs text-muted-foreground">User name<input value={install.username} autoComplete="off" autoCapitalize="off" onChange={(e) => setInstall({ ...install, username: e.target.value })} className={field} required /></label>
                <label className="text-xs text-muted-foreground">Password, used once<input type="password" autoComplete="off" value={install.password} onChange={(e) => setInstall({ ...install, password: e.target.value })} className={field} required /></label>
                <button type="submit" disabled={busy} className={toolBtn("primary")}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Add key</button>
              </form>
              <button disabled={busy} onClick={() => call(() => authFetch("/api/ssh/server-key", { method: "DELETE" }), "Server key removed")} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /> Remove the key</button>
            </>
          )}
        </>
      )}
    </div>
  )
}

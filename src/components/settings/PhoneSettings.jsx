import React, { useEffect, useState } from "react"
import { Smartphone, BellOff } from "lucide-react"
import { authFetch } from "../../lib/api"
import { useToast } from "../Toast"
import { Section } from "./Section"

// The browser offers its install prompt once, early, so it is caught at module load.
let deferred = null
const listeners = new Set()
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; listeners.forEach((f) => f()) })
  window.addEventListener("appinstalled", () => { deferred = null; listeners.forEach((f) => f()) })
}

const standalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true)
const ios = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent)
const secure = typeof window !== "undefined" && window.isSecureContext
const capable = typeof navigator !== "undefined" && "serviceWorker" in navigator && "PushManager" in window

const b64ToBytes = (s) => {
  const pad = "=".repeat((4 - (s.length % 4)) % 4)
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

function InstallPart({ tick }) {
  if (standalone()) return <p className="text-sm text-muted-foreground">You are using the installed app.</p>
  if (deferred) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Add it to your home screen or desktop. It opens in its own window, without the browser bars.</p>
        <button onClick={async () => { deferred.prompt(); await deferred.userChoice; deferred = null; tick() }} className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90">Install app</button>
      </div>
    )
  }
  if (ios()) return <p className="text-sm text-muted-foreground">In Safari, tap the Share button, then Add to Home Screen. Notifications on iPhone only work from the installed app.</p>
  return <p className="text-sm text-muted-foreground">Use your browser's menu and choose Install app, or Add to Home screen. If you do not see it, reload this page once and try again.</p>
}

function NotifyPart() {
  const toast = useToast()
  const [sub, setSub] = useState(null)
  const [busy, setBusy] = useState(false)
  const [perm, setPerm] = useState(typeof Notification !== "undefined" ? Notification.permission : "denied")

  useEffect(() => {
    if (!capable) return
    navigator.serviceWorker.getRegistration("/").then((r) => r?.pushManager.getSubscription()).then((s) => setSub(s || null)).catch(() => {})
  }, [])

  const enable = async () => {
    setBusy(true)
    try {
      const p = await Notification.requestPermission()
      setPerm(p)
      if (p !== "granted") throw new Error("Notifications are blocked for this site. Allow them in the browser's site settings, then try again.")
      const reg = await navigator.serviceWorker.register("/sw.js")
      await navigator.serviceWorker.ready
      const { key } = await (await authFetch("/api/push/key")).json()
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) })
      const res = await authFetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s.toJSON()) })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || "The server rejected the subscription")
      setSub(s)
      toast.success("Notifications are on for this device")
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const disable = async () => {
    setBusy(true)
    try {
      await authFetch("/api/push/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) })
      await sub.unsubscribe()
      setSub(null)
    } finally {
      setBusy(false)
    }
  }

  const test = async () => {
    const res = await authFetch("/api/push/test", { method: "POST" })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) return toast.error(j.message || "Test failed")
    const bad = (j.results || []).find((r) => !r.ok)
    if (bad) toast.error(`The push service said: ${bad.error}`); else toast.success("Sent. It should appear in a moment.")
  }

  if (!capable) return <p className="text-sm text-muted-foreground">This browser doesn't support push notifications. On iPhone, install the app to the Home Screen first (Share, then Add to Home Screen).</p>
  return (
    <div className="flex flex-wrap items-center gap-2">
      {sub ? (
        <>
          <button onClick={test} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Send a test</button>
          <button onClick={disable} disabled={busy} className="flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm hover:bg-secondary"><BellOff className="h-4 w-4" /> Turn off on this device</button>
          <span className="text-sm text-chart-2">On for this device</span>
        </>
      ) : (
        <button onClick={enable} disabled={busy || perm === "denied"} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">Turn on for this device</button>
      )}
      {perm === "denied" && !sub && <span className="text-sm text-destructive">Blocked in browser settings</span>}
    </div>
  )
}

// Installing the app and phone notifications share one requirement, a secure (https) address,
// so they live in one card and the explanation is shown once.
export function PhoneSettings({ isAdmin }) {
  const [, setN] = useState(0)
  const tick = () => setN((n) => n + 1)
  useEffect(() => { listeners.add(tick); return () => listeners.delete(tick) }, [])

  return (
    <Section
      title="Phone app and notifications"
      icon={Smartphone}
      description="Install Homelab OS on your phone and get a notification when a monitor goes down, a backup fails or updates are waiting."
    >
      {!secure ? (
        <div className="space-y-2 text-sm">
          <p className="rounded-lg border border-chart-4/40 bg-chart-4/10 p-3">Browsers only allow installing and notifications on secure (https) pages, and this page is plain http.</p>
          <p className="text-muted-foreground">The easy way is Tailscale. Turn on HTTPS certificates in the Tailscale admin console (DNS page), then on the server run:</p>
          <pre className="overflow-x-auto rounded-lg bg-black/40 p-3 font-mono text-xs">sudo tailscale serve --bg 3333</pre>
          <p className="text-muted-foreground">Then open the dashboard at the https address it prints, and come back to this page.</p>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <h4 className="text-sm font-medium">Install</h4>
            <InstallPart tick={tick} />
          </div>
          {isAdmin && (
            <div className="space-y-2 border-t border-border pt-4">
              <h4 className="text-sm font-medium">Notifications</h4>
              <NotifyPart />
            </div>
          )}
        </>
      )}
    </Section>
  )
}

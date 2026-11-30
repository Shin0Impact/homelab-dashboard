import React, { useEffect, useState } from "react"
import { Smartphone } from "lucide-react"
import { glass } from "../UIHelpers"

// The browser offers its install prompt once, early, so it is caught at module load.
let deferred = null
const listeners = new Set()
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; listeners.forEach((f) => f()) })
  window.addEventListener("appinstalled", () => { deferred = null; listeners.forEach((f) => f()) })
}

const standalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true)
const ios = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent)

export function InstallSettings() {
  const [, tick] = useState(0)
  useEffect(() => { const f = () => tick((n) => n + 1); listeners.add(f); return () => listeners.delete(f) }, [])

  const secure = typeof window !== "undefined" && window.isSecureContext
  let body
  if (standalone()) body = <p className="text-sm text-muted-foreground">You are using the installed app.</p>
  else if (deferred) {
    body = (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Add it to your home screen or desktop. It opens in its own window, without the browser bars.</p>
        <button onClick={async () => { deferred.prompt(); await deferred.userChoice; deferred = null; tick((n) => n + 1) }} className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90">Install app</button>
      </div>
    )
  } else if (!secure) {
    body = (
      <div className="space-y-1.5 text-sm text-muted-foreground">
        <p>Phones only install an app from a secure (https) address, and this one is plain http.</p>
        <p>The simplest way is Tailscale: run <code className="rounded bg-secondary px-1.5 py-0.5 text-xs">sudo tailscale serve --bg 3333</code> on the server, then open the https address it prints.</p>
      </div>
    )
  } else if (ios()) {
    body = <p className="text-sm text-muted-foreground">In Safari, tap the Share button, then Add to Home Screen. Notifications on iPhone only work from the installed app.</p>
  } else {
    body = <p className="text-sm text-muted-foreground">Use your browser's menu and choose Install app, or Add to Home screen. If you do not see it, reload this page once and try again.</p>
  }

  return (
    <section className={`space-y-3 rounded-2xl p-5 ${glass}`}>
      <h3 className="flex items-center gap-2 font-semibold"><Smartphone className="h-4 w-4 text-primary" /> Install as an app</h3>
      {body}
    </section>
  )
}

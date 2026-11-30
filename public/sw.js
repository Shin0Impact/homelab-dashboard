// Service worker: shows push notifications. It does not cache pages, so an
// app update is always picked up on the next load.
self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()))

// Some browsers only offer to install an app whose worker handles fetches. This one passes everything through.
self.addEventListener("fetch", () => {})

self.addEventListener("push", (event) => {
  let data = { title: "Homelab OS", body: "" }
  try { data = { ...data, ...event.data.json() } } catch { /* plain text push */ }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: data.tag || undefined,
      data: { url: data.url || "/" },
    }),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const url = event.notification.data?.url || "/"
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => "focus" in c)
      return open ? open.focus() : self.clients.openWindow(url)
    }),
  )
})

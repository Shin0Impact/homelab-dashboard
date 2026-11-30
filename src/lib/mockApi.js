import { state, resetDemoState, getFakeTelemetry, getFakeProcesses, getFakeLogs, seedComposeFor } from "./demoData"

// Wraps a plain value as something that looks like a fetch() Response:
// same .ok / .status / .json() / .text() shape callers already expect,
// so every existing authFetch() call site works completely unmodified.
function mockResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  }
}

function delay(ms = 220 + Math.random() * 180) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function toContainerShape(s) {
  return {
    id: s.id,
    containerName: s.containerName,
    name: s.name,
    stack: s.stack,
    labels: {},
    status: s.online ? "online" : "offline",
    online: s.online,
    state: s.online ? "running" : "exited",
    category: s.category,
    icon: s.icon,
    port: s.port,
    url: `#`,
    image: s.image,
    ports: [],
    isCustom: s.isCustom,
    hidden: s.hidden,
    is_favorite: s.isFavorite,
    favorite: s.isFavorite,
  }
}

function buildStacksPayload() {
  const groups = {}
  for (const s of state.services) {
    if (!groups[s.stack]) groups[s.stack] = { name: s.stack, containers: [], status: "stopped" }
    groups[s.stack].containers.push({
      id: s.id,
      name: s.containerName,
      state: s.online ? "running" : "exited",
      image: s.image,
    })
  }
  Object.values(groups).forEach((g) => {
    if (g.containers.some((c) => c.state === "running")) g.status = "running"
  })
  return Object.values(groups)
}

// Routes a (method, path) pair to a handler. Path patterns use simple
// colon-params, matched against the URL's pathname only (query strings and
// the leading /api are stripped by the caller).
const routes = [
  {
    method: "POST",
    pattern: /^\/register$/,
    handler: async () => {
      await delay()
      return mockResponse(201, {
        token: "demo-token",
        user: { id: "demo-admin", username: "demo-admin", role: "Admin" },
      })
    },
  },
  {
    method: "GET",
    pattern: /^\/setup-status$/,
    handler: async () => mockResponse(200, { setupRequired: false }),
  },
  {
    method: "POST",
    pattern: /^\/login$/,
    handler: async () => {
      // Demo mode accepts anything, the point is to remove friction, not
      // to test the real auth flow.
      await delay()
      return mockResponse(200, {
        token: "demo-token",
        user: { id: "demo-admin", username: "demo-admin", role: "Admin" },
      })
    },
  },

  {
    method: "GET",
    pattern: /^\/(containers|services)$/,
    handler: async () => {
      await delay()
      const visible = state.services.filter((s) => !s.hidden)
      return mockResponse(200, {
        services: visible.map(toContainerShape),
        totalContainers: visible.length,
        onlineCount: visible.filter((s) => s.online).length,
      })
    },
  },
  {
    method: "GET",
    pattern: /^\/services\/hidden$/,
    handler: async () => {
      await delay()
      return mockResponse(200, { services: state.services.filter((s) => s.hidden).map(toContainerShape) })
    },
  },
  {
    method: "POST",
    pattern: /^\/services$/,
    handler: async (m, body) => {
      await delay()
      const svc = {
        id: `demo-custom-${Date.now()}`,
        containerName: body.name || "custom-service",
        name: body.name || "Custom Service",
        stack: "standalone",
        category: body.category || "Infra",
        icon: body.icon || "container",
        port: body.port || null,
        image: "custom",
        online: true,
        hidden: false,
        isCustom: true,
        isFavorite: false,
      }
      state.services.push(svc)
      return mockResponse(201, toContainerShape(svc))
    },
  },
  {
    method: "PUT",
    pattern: /^\/services\/([^/]+)$/,
    handler: async (m, body) => {
      await delay()
      const svc = state.services.find((s) => s.id === m[1])
      if (!svc) return mockResponse(404, { error: "Not found" })
      if ("hidden" in body) svc.hidden = body.hidden
      if ("is_favorite" in body || "favorite" in body) svc.isFavorite = Boolean(body.is_favorite || body.favorite)
      if (body.name) svc.name = body.name
      if (body.category) svc.category = body.category
      if (body.icon) svc.icon = body.icon
      return mockResponse(200, { success: true, service: toContainerShape(svc) })
    },
  },
  {
    method: "DELETE",
    pattern: /^\/services\/([^/]+)$/,
    handler: async (m) => {
      await delay()
      const svc = state.services.find((s) => s.id === m[1])
      if (svc && !svc.isCustom) {
        svc.hidden = true
        return mockResponse(200, { success: true, hidden: true })
      }
      state.services = state.services.filter((s) => s.id !== m[1])
      return mockResponse(200, { success: true, deleted: true })
    },
  },

  {
    method: "POST",
    pattern: /^\/containers\/([^/]+)\/(start|stop|restart)$/,
    handler: async (m) => {
      await delay(400)
      const svc = state.services.find((s) => s.id === m[1])
      if (svc) svc.online = m[2] !== "stop"
      return mockResponse(200, { success: true })
    },
  },
  {
    method: "GET",
    pattern: /^\/containers\/([^/]+)\/logs$/,
    handler: async (m) => {
      await delay()
      const svc = state.services.find((s) => s.id === m[1])
      return mockResponse(200, getFakeLogs(svc?.containerName || "container"))
    },
  },

  {
    method: "GET",
    pattern: /^\/telemetry$/,
    handler: async () => mockResponse(200, getFakeTelemetry()),
  },
  {
    method: "GET",
    pattern: /^\/telemetry\/processes$/,
    handler: async () => {
      await delay()
      return mockResponse(200, { processes: getFakeProcesses() })
    },
  },
  {
    method: "GET",
    pattern: /^\/services-telemetry$/,
    handler: async () => mockResponse(200, {
      ytdl: { label: "Lidarr YT Downloader", detail: "3 in queue", status: "online", hot: true, container: "lidarr" },
      frigate: { label: "Frigate", detail: "person (porch) • 2m ago", status: "online", hot: true, container: "frigate" },
      immich: { label: "Immich", detail: "12,400 photos · 310 videos · 96 GB", status: "online", hot: false, container: "immich-server" },
    }),
  },
  {
    method: "GET",
    pattern: /^\/tailscale$/,
    handler: async () => mockResponse(200, { connected: true, devicesCount: 4, tailnet: "demo-tailnet.ts.net" }),
  },
  {
    method: "GET",
    pattern: /^\/tailscale\/devices/,
    handler: async () => {
      const ago = (m) => Date.now() - m * 60000
      return mockResponse(200, {
        connected: true, tailnet: "demo-tailnet.ts.net", magicDns: "demo-tailnet.ts.net", state: "Running", health: [],
        devices: [
          { name: "homelab", dns: "homelab", ip: "100.64.0.1", os: "linux", tags: [], online: true, direct: true, isSelf: true, canBeExitNode: true, lastSeen: ago(0) },
          { name: "pixel-8", dns: "pixel-8", ip: "100.64.0.2", os: "android", tags: [], online: true, relay: "tlv", lastSeen: ago(1) },
          { name: "desktop", dns: "desktop", ip: "100.64.0.3", os: "windows", tags: [], online: false, lastSeen: ago(300) },
        ],
      })
    },
  },
  {
    method: "POST",
    pattern: /^\/network\/lan\/.+\/wake/,
    handler: async () => mockResponse(200, { ok: true }),
  },
  {
    method: "GET",
    pattern: /^\/network\/lan/,
    handler: async () => {
      const now = Date.now()
      return mockResponse(200, {
        error: "",
        networks: [{ iface: "eth0", address: "192.168.1.20", bits: 24 }],
        devices: [
          { mac: "a4:83:e7:00:00:01", ip: "192.168.1.1", name: "Router", hostname: "", random: false, online: true, isNew: false, first: now - 9e8, last: now },
          { mac: "a4:83:e7:00:00:02", ip: "192.168.1.20", name: "Homelab", hostname: "homelab", random: false, online: true, isNew: false, first: now - 9e8, last: now },
          { mac: "da:a1:19:00:00:03", ip: "192.168.1.34", name: "", hostname: "", random: true, online: true, isNew: true, first: now - 3600e3, last: now },
          { mac: "a4:83:e7:00:00:04", ip: "192.168.1.50", name: "Living room TV", hostname: "", random: false, online: false, isNew: false, first: now - 9e8, last: now - 7200e3 },
        ],
      })
    },
  },
  {
    method: "GET",
    pattern: /^\/disks\/overview/,
    handler: async () => {
      const u = (used, total) => ({ totalBytes: total, usedBytes: used, freeBytes: total - used, percent: Math.round((used / total) * 100) })
      const TB = 1024 ** 4, GB = 1024 ** 3
      return mockResponse(200, {
        smartAvailable: true, smartReason: null,
        pools: [{ path: "/mnt/pool", usage: u(4.1 * TB, 6 * TB), branches: [{ path: "/mnt/disk1", usage: u(2.3 * TB, 4 * TB) }, { path: "/mnt/disk2", usage: u(1.8 * TB, 2 * TB) }] }],
        drives: [
          { name: "nvme0n1", model: "Samsung 970 EVO", kind: "NVMe", sizeBytes: 500 * GB, removable: false,
            smart: { status: "healthy", tempC: 38, warnings: [] },
            partitions: [{ name: "nvme0n1p2", sizeBytes: 499 * GB, fsType: "ext4", mounts: ["/opt/stacks"], pools: [], usage: u(190 * GB, 480 * GB) }] },
          { name: "sda", model: "WDC WD40EFRX", kind: "HDD", sizeBytes: 4 * TB, removable: false,
            smart: { status: "healthy", tempC: 34, warnings: [] },
            partitions: [{ name: "sda1", sizeBytes: 4 * TB, fsType: "ext4", mounts: ["/mnt/disk1"], pools: ["/mnt/pool"], usage: u(2.3 * TB, 4 * TB) }] },
          { name: "sdb", model: "ST2000DM008", kind: "HDD", sizeBytes: 2 * TB, removable: false,
            smart: { status: "warning", tempC: 41, warnings: ["12 reallocated sectors"] },
            partitions: [{ name: "sdb1", sizeBytes: 2 * TB, fsType: "ext4", mounts: ["/mnt/disk2"], pools: ["/mnt/pool"], usage: u(1.8 * TB, 2 * TB) }] },
        ],
      })
    },
  },
  {
    method: "GET",
    pattern: /^\/storage$/,
    handler: async () => mockResponse(200, {
      usedFormatted: "1.8 TB",
      totalFormatted: "4.0 TB",
      percentage: 45,
      driveCount: 2,
      drives: [
        { mount: "System", percentage: 38, usedFormatted: "190 GB", totalFormatted: "500 GB" },
        { mount: "Storage", percentage: 60, usedFormatted: "1.2 TB", totalFormatted: "2.0 TB" },
      ],
    }),
  },

  {
    method: "GET",
    pattern: /^\/settings$/,
    handler: async () => mockResponse(200, state.settings),
  },
  {
    method: "PUT",
    pattern: /^\/settings$/,
    handler: async (m, body) => {
      state.settings = { ...state.settings, ...body }
      return mockResponse(200, { success: true, settings: state.settings })
    },
  },

  {
    method: "GET",
    pattern: /^\/users$/,
    handler: async () => mockResponse(200, state.users),
  },
  {
    method: "POST",
    pattern: /^\/users$/,
    handler: async (m, body) => {
      if (!body.password || body.password.length < 8) {
        return mockResponse(400, { message: "Password must be at least 8 characters" })
      }
      const u = { id: `demo-user-${Date.now()}`, username: body.username, role: body.role || "Viewer" }
      state.users.push(u)
      return mockResponse(201, u)
    },
  },
  {
    method: "PUT",
    pattern: /^\/users\/([^/]+)\/password$/,
    handler: async (m, body) => {
      if (!body.newPassword || body.newPassword.length < 8) {
        return mockResponse(400, { message: "New password must be at least 8 characters" })
      }
      return mockResponse(200, { message: "Password updated (demo, not actually stored)." })
    },
  },
  {
    method: "DELETE",
    pattern: /^\/users\/([^/]+)$/,
    handler: async (m) => {
      const target = state.users.find((u) => u.id === m[1])
      const adminCount = state.users.filter((u) => u.role === "Admin").length
      if (target?.role === "Admin" && adminCount <= 1) {
        return mockResponse(403, { message: "Cannot delete the last remaining Admin account" })
      }
      state.users = state.users.filter((u) => u.id !== m[1])
      return mockResponse(200, { message: "User deleted" })
    },
  },

  {
    method: "GET",
    pattern: /^\/containers\/([^/]+)\/logs\/stream$/,
    handler: async (m) => mockResponse(200, getFakeLogs(m[1])),
  },
  {
    method: "GET",
    pattern: /^\/homepage$/,
    handler: async () =>
      mockResponse(200, {
        groups: [{ id: "g1", name: "Links", bookmarks: [{ id: "b1", name: "GitHub", url: "https://github.com" }, { id: "b2", name: "Tailscale", url: "https://login.tailscale.com" }] }],
        widgets: [{ id: "w1", type: "adguard", name: "AdGuard Home" }, { id: "w2", type: "qbittorrent", name: "qBittorrent" }],
        monitors: [{ id: "m1", name: "Immich", kind: "http", target: "http://immich", intervalSec: 60 }, { id: "m2", name: "Frigate", kind: "http", target: "http://frigate", intervalSec: 60 }],
        uptime: {
          m1: { up: true, ms: 42, info: "HTTP 200", uptimePct: 100, history: Array(40).fill(1) },
          m2: { up: true, ms: 18, info: "HTTP 200", uptimePct: 97.5, history: [...Array(20).fill(1), 0, ...Array(19).fill(1)] },
        },
        discovered: [],
        widgetTypes: {},
      }),
  },
  { method: "PUT", pattern: /^\/homepage$/, handler: async (m, body) => mockResponse(200, body) },
  {
    method: "GET",
    pattern: /^\/widgets\/([^/]+)\/data$/,
    handler: async (m) =>
      mockResponse(200, m[1] === "w1"
        ? { ok: true, items: [{ label: "Queries", value: "48,213" }, { label: "Blocked", value: "11,902" }, { label: "Block rate", value: "24.7%" }] }
        : { ok: true, items: [{ label: "Down", value: "3.4 MB/s" }, { label: "Up", value: "0.2 MB/s" }, { label: "Torrents", value: "12 (2 active)" }] }),
  },
  {
    method: "GET",
    pattern: /^\/apps\/templates$/,
    handler: async () =>
      mockResponse(200, [
        { id: "jellyfin", name: "Jellyfin", category: "Media", icon: "jellyfin", description: "Free media server for movies, shows and music.", fields: [{ key: "WEB_PORT", label: "Web port", default: "8096" }] },
        { id: "uptime-kuma", name: "Uptime Kuma", category: "Infra", icon: "uptime-kuma", description: "Uptime monitoring with notifications.", fields: [{ key: "WEB_PORT", label: "Web port", default: "3001" }] },
        { id: "vaultwarden", name: "Vaultwarden", category: "Infra", icon: "vaultwarden", description: "Bitwarden-compatible password manager.", fields: [{ key: "WEB_PORT", label: "Web port", default: "8222" }] },
      ]),
  },
  { method: "POST", pattern: /^\/apps\/render$/, handler: async (m, body) => mockResponse(200, { name: body.id, compose: "services: {}\n", env: "" }) },
  {
    method: "GET",
    pattern: /^\/files\/roots$/,
    handler: async () => mockResponse(200, [{ index: 0, label: "Storage", path: "/srv/data" }]),
  },
  {
    method: "GET",
    pattern: /^\/files\/list$/,
    handler: async () =>
      mockResponse(200, { path: "/", entries: [
        { name: "immich-app", dir: true, size: null, mtime: 0 },
        { name: "media-stack", dir: true, size: null, mtime: 0 },
        { name: "notes.txt", dir: false, size: 2048, mtime: 0 },
      ] }),
  },
  {
    method: "GET",
    pattern: /^\/stacks$/,
    handler: async () => {
      await delay()
      const stacks = buildStacksPayload().map((g) => {
        const running = g.containers.filter((c) => c.state === "running").length
        return {
          name: g.name, managed: true, file: "compose.yaml", total: g.containers.length, running,
          state: running === g.containers.length ? "running" : running === 0 ? "stopped" : "partial",
          isSelf: false,
        }
      })
      return mockResponse(200, { root: "/opt/stacks", stacks })
    },
  },
  {
    method: "GET",
    pattern: /^\/stacks\/([^/]+)$/,
    handler: async (m) => {
      await delay()
      return mockResponse(200, { name: m[1], file: "compose.yaml", compose: seedComposeFor(m[1]), env: "# demo .env\nTZ=UTC\n" })
    },
  },
  {
    method: "POST",
    pattern: /^\/stacks$/,
    handler: async () => mockResponse(201, { name: "demo" }),
  },
  {
    method: "PUT",
    pattern: /^\/stacks\/([^/]+)$/,
    handler: async (m, body) => {
      await delay(500)
      return body.deploy
        ? mockResponse(200, `$ docker compose -p ${m[1]} up -d --remove-orphans\n(demo) nothing was changed\n\n[done]\n`)
        : mockResponse(200, { saved: true })
    },
  },
  {
    method: "POST",
    pattern: /^\/stacks\/([^/]+)\/(up|down|restart|stop|start|pull|update)$/,
    handler: async (m) => {
      await delay(500)
      if (m[2] === "down" || m[2] === "stop") state.services.filter((s) => s.stack === m[1]).forEach((s) => (s.online = false))
      if (m[2] === "up" || m[2] === "start") state.services.filter((s) => s.stack === m[1]).forEach((s) => (s.online = true))
      return mockResponse(200, `$ docker compose -p ${m[1]} ${m[2]}\n(demo) simulated\n\n[done]\n`)
    },
  },
  {
    method: "DELETE",
    pattern: /^\/stacks\/([^/]+)$/,
    handler: async () => mockResponse(200, { message: "Stack removed (demo)" }),
  },
]

export async function mockFetch(url, options = {}) {
  const method = (options.method || "GET").toUpperCase()
  const path = url.replace(/^\/api/, "").split("?")[0]

  let body = {}
  if (options.body) {
    try {
      body = JSON.parse(options.body)
    } catch {
      body = {}
    }
  }

  for (const route of routes) {
    if (route.method !== method) continue
    const match = path.match(route.pattern)
    if (match) {
      return route.handler(match, body)
    }
  }

  return mockResponse(404, { error: "Not found in demo mode", path })
}

export { resetDemoState }

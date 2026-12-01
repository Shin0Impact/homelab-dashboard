import React, { useState, useEffect, useCallback, lazy, Suspense, startTransition } from "react"
import { Fab } from "./components/Fab"
import { PreviewContext } from "./lib/preview"
import { SwipeNav } from "./components/SwipeNav"
import { useHomeNetwork } from "./lib/homeNetwork"
import { DEFAULT_ACCENT } from "./lib/accents"
import { applyFavicon } from "./lib/favicon"
import { fetchSharedSettings, pickFromServer } from "./lib/sharedSettings"
import { setSettings } from "./store/settingsSlice"
import { useDispatch, useSelector } from "react-redux"
import { updateTelemetryData, setTelemetryError } from "./store/telemetrySlice"
import { Dashboard } from "./components/Dashboard"
import { Login } from "./components/Login"
import { Setup } from "./components/Setup"
import { Manage } from "./components/Manage"
import { Stacks } from "./components/Stacks"
import { Containers } from "./components/Containers"
import { Apps } from "./components/Apps"
import { Files } from "./components/Files"
import { Metrics } from "./components/Metrics"
import { Network } from "./components/Network"
import { Storage } from "./components/Storage"
const Ssh = lazy(() => import("./components/Ssh"))
import { CommandPalette } from "./components/CommandPalette"
import { Sidebar, Topbar, SWIPE_PAGES } from "./components/Navigation"
import { PageCarousel } from "./components/PageCarousel"
import { Settings } from "./components/Settings"
import { ToastProvider } from "./components/Toast"
import { ContextMenuLayer } from "./components/ContextMenu"
import { ConfirmProvider } from "./components/ConfirmDialog"
import { authFetch, apiFetch, onAuthExpired, isAuthed, getStoredUser, saveSession, clearSession, DEMO_MODE } from "./lib/api"
import { DemoBanner } from "./components/DemoBanner"

const PAGE_META = {
  dashboard: { title: "Home", subtitle: "What's running on this server" },
  manage: { title: "Services", subtitle: "Names, categories, favorites and hidden containers" },
  containers: { title: "Containers", subtitle: "Start, stop, read logs, open a shell" },
  apps: { title: "App Store", subtitle: "Install apps as compose stacks" },
  files: { title: "Files", subtitle: "Browse and transfer" },
  stacks: { title: "Stacks", subtitle: "Compose files and deployments" },
  network: { title: "Network", subtitle: "Tailscale devices" },
  ssh: { title: "SSH", subtitle: "A terminal on your server" },
  storage: { title: "Storage", subtitle: "Drives, health and pooling" },
  metrics: { title: "Metrics", subtitle: "CPU, memory, network and processes" },
  settings: { title: "Settings", subtitle: "General settings, updates, backups, schedules and activity" },
}

function AppShell() {
  const dispatch = useDispatch()

  const [authed, setAuthed] = useState(() => isAuthed())
  const [user, setUser] = useState(() => getStoredUser())

  const isAdmin = user?.role === "Admin"

  // The page lives in the URL hash (#/files, #/maintenance/backups) so a refresh,
  // the back button and bookmarks all return to the same place.
  const fromHash = () => {
    const [p, tab] = window.location.hash.replace(/^#\/?/, "").split("/")
    if (p === "maintenance") return { page: "settings", intent: tab || "updates" } // old links
    return PAGE_META[p] ? { page: p, intent: p === "settings" && tab ? tab : null } : { page: "dashboard", intent: null }
  }
  const [page, setPage] = useState(() => fromHash().page)
  const [intent, setIntent] = useState(() => fromHash().intent) // one-shot hint for the page we are opening, e.g. "new"
  const [peek, setPeek] = useState(null) // page (and tab) previewed beside the current one while swiping
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [phone, setPhone] = useState(() => window.matchMedia("(max-width: 767px)").matches)
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)")
    const on = () => setPhone(mq.matches)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  const goTo = useCallback((p, i = null) => {
    if (p === "maintenance") { p = "settings"; i = i || "updates" } // Maintenance is a set of tabs in Settings
    setPage(p)
    setIntent(i)
    const hash = p === "dashboard" ? "" : `#/${p}${p === "settings" && i && i !== "general" ? `/${i}` : ""}`
    if (window.location.hash !== hash) {
      // Home is the plain address, with no hash at all.
      if (hash) window.location.hash = hash
      else window.history.pushState(null, "", window.location.pathname + window.location.search)
    }
  }, [])
  useEffect(() => {
    const onHash = () => { const h = fromHash(); setPage(h.page); setIntent(h.intent) }
    window.addEventListener("hashchange", onHash)
    window.addEventListener("popstate", onHash)
    return () => {
      window.removeEventListener("hashchange", onHash)
      window.removeEventListener("popstate", onHash)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPaletteOpen((o) => !o) }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
  const [services, setServices] = useState([])
  const [categories, setCategories] = useState([])

  // Whether an admin account exists yet: null = still checking, true/false
  // once we know. Checked once on load, only matters while logged out.
  const [setupRequired, setSetupRequired] = useState(null)

  const handleLogout = useCallback(() => {
    clearSession()
    setUser(null)
    setAuthed(false)
  }, [])

  // If any authFetch() call anywhere in the app gets a 401 (token expired,
  // revoked, or invalid), drop back to the login screen instead of leaving
  // every poller silently failing in the background.
  useEffect(() => {
    return onAuthExpired(() => {
      handleLogout()
    })
  }, [handleLogout])

  useEffect(() => {
    if (authed) return
    let cancelled = false
    apiFetch("/api/setup-status")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setSetupRequired(Boolean(data.setupRequired))
      })
      .catch(() => {
        // If we can't tell, default to the login form rather than getting stuck.
        if (!cancelled) setSetupRequired(false)
      })
    return () => {
      cancelled = true
    }
  }, [authed])

  // Store favorite service IDs in localStorage so polling doesn't overwrite them
  const [favoriteIds, setFavoriteIds] = useState(() => {
    const saved = localStorage.getItem("homelab_favorite_ids")
    return saved ? JSON.parse(saved) : []
  })

  // Look and categories are shared by every device: read them from the server on
  // load and whenever this tab comes back to the front, so a change made on one
  // device shows up on the others without opening Settings.
  useEffect(() => {
    let alive = true
    const pull = async () => {
      const data = pickFromServer(await fetchSharedSettings())
      if (alive && data) dispatch(setSettings(data))
    }
    pull()
    const onVisible = () => { if (document.visibilityState === "visible") pull() }
    document.addEventListener("visibilitychange", onVisible)
    return () => { alive = false; document.removeEventListener("visibilitychange", onVisible) }
  }, [dispatch, authed])

  const theme = useSelector((state) => state.settings?.theme || "default")
  useHomeNetwork()
  const accent = useSelector((state) => state.settings?.accent || DEFAULT_ACCENT)

  useEffect(() => {
    document.documentElement.dataset.accent = accent
    applyFavicon()
  }, [accent])

  useEffect(() => {
    const root = document.documentElement
    root.classList.remove("amoled", "light")

    if (theme === "amoled") {
      root.classList.add("amoled")
    } else if (theme === "light") {
      root.classList.add("light")
    }
  }, [theme])

  // Telemetry Polling Effect (Fixed 1 second interval / 1000ms)
  useEffect(() => {
    if (!authed) return

    const fetchTelemetry = async () => {
      try {
        const res = await authFetch("/api/telemetry")
        if (!res.ok) throw new Error("Telemetry request failed")
        const data = await res.json()
        dispatch(updateTelemetryData(data))
      } catch (err) {
        dispatch(setTelemetryError("Telemetry endpoint unreachable."))
      }
    }

    fetchTelemetry()
    const interval = setInterval(fetchTelemetry, 1000)
    return () => clearInterval(interval)
  }, [authed, dispatch])

  // Helper to apply favorite status from localStorage onto raw API data
  const applyFavorites = useCallback(
    (rawServices) => {
      return rawServices.map((s) => {
        const isFav = favoriteIds.includes(s.id) || Boolean(s.is_favorite || s.favorite)
        return {
          ...s,
          is_favorite: isFav,
          favorite: isFav,
        }
      })
    },
    [favoriteIds]
  )

  const fetchContainers = useCallback(async () => {
    try {
      const res = await authFetch("/api/containers")
      const data = await res.json()

      let rawList = []
      if (Array.isArray(data)) {
        rawList = data
      } else {
        rawList = data.services || []
        setCategories(data.categories || [])
      }

      setServices(applyFavorites(rawList))
    } catch (err) {
      console.error("Failed to load services:", err)
    }
  }, [applyFavorites])

  // Container Polling Effect (Fixed 5 seconds interval)
  useEffect(() => {
    if (!authed) return
    fetchContainers()
    const interval = setInterval(fetchContainers, 5000)
    return () => clearInterval(interval)
  }, [authed, fetchContainers])

  const handleAddService = async (newService) => {
    try {
      await authFetch("/api/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newService),
      })
      fetchContainers()
    } catch (err) {
      console.error("Failed to add service:", err)
    }
  }

  const handleUpdateService = async (updatedService) => {
    const isFav = Boolean(updatedService.is_favorite || updatedService.favorite)
    let updatedFavs = [...favoriteIds]

    if (isFav && !updatedFavs.includes(updatedService.id)) {
      updatedFavs.push(updatedService.id)
    } else if (!isFav && updatedFavs.includes(updatedService.id)) {
      updatedFavs = updatedFavs.filter((id) => id !== updatedService.id)
    }

    setFavoriteIds(updatedFavs)
    localStorage.setItem("homelab_favorite_ids", JSON.stringify(updatedFavs))

    setServices((prev) =>
      prev.map((s) => (s.id === updatedService.id ? { ...updatedService, is_favorite: isFav, favorite: isFav } : s))
    )

    try {
      await authFetch(`/api/services/${updatedService.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedService),
      })
    } catch (err) {
      console.error("Failed to persist service update to backend:", err)
    }
  }

  const handleDeleteService = async (id) => {
    try {
      await authFetch(`/api/services/${id}`, { method: "DELETE" })
      fetchContainers()
    } catch (err) {
      console.error("Failed to delete service:", err)
    }
  }

  const handleLogin = (data) => {
    saveSession({ token: data?.token, user: data?.user, remember: data?.remember ?? true })
    if (data?.user) setUser(data.user)
    setAuthed(true)
  }

  if (!authed) {
    if (setupRequired === null) {
      return (
        <div className="flex min-h-svh items-center justify-center bg-background">
          <div className="text-sm text-muted-foreground">Loading...</div>
        </div>
      )
    }
    return (
      <>
        {DEMO_MODE && <DemoBanner />}
        {setupRequired ? <Setup onRegistered={handleLogin} /> : <Login onSignIn={handleLogin} />}
      </>
    )
  }

  const renderPage = (p, o = {}) => (
    <>
          {p === "dashboard" && (
            <Dashboard
              services={services}
              categories={categories}
              onRefresh={fetchContainers}
              isAdmin={isAdmin}
              onNavigate={goTo}
            />
          )}
          {p === "manage" && (
            <Manage
              services={services}
              categories={categories}
              onAdd={handleAddService}
              onUpdate={handleUpdateService}
              onDelete={handleDeleteService}
              onRefresh={fetchContainers}
              isAdmin={isAdmin}
            />
          )}
          {p === "stacks" && (
            <Stacks
              onRefresh={fetchContainers}
              isAdmin={isAdmin}
              intent={o.preview ? null : intent}
              clearIntent={() => !o.preview && setIntent(null)}
            />
          )}
          {p === "containers" && <Containers services={services} onRefresh={fetchContainers} isAdmin={isAdmin} />}
          {p === "apps" && <Apps isAdmin={isAdmin} onInstalled={fetchContainers} />}
          {p === "files" && <Files isAdmin={isAdmin} />}
                    {p === "network" && <Network />}
          {p === "ssh" && <Suspense fallback={null}><Ssh isAdmin={isAdmin} /></Suspense>}
          {p === "storage" && <Storage isAdmin={isAdmin} />}
          {p === "metrics" && <Metrics isAdmin={isAdmin} />}
          {p === "settings" && <Settings isAdmin={isAdmin} tab={o.preview ? o.tab : intent} onTab={(t) => !o.preview && goTo("settings", t)} />}
    </>
  )

  const meta = PAGE_META[page] || PAGE_META.dashboard

  return (
    <div className="flex min-h-svh w-full flex-col bg-background text-foreground">
      {DEMO_MODE && <DemoBanner />}
      <div className="flex min-h-0 w-full flex-1 flex-col md:flex-row">
        <Sidebar user={user} current={page} onNavigate={goTo} onLogout={handleLogout} onSearch={() => setPaletteOpen(true)} />

      <main className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        <div className="hidden md:block">
          <Topbar title={meta.title} subtitle={meta.subtitle} onSearch={() => setPaletteOpen(true)} />
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {phone && SWIPE_PAGES.includes(page) ? (
          <PageCarousel page={page} pages={SWIPE_PAGES} render={renderPage} onNavigate={goTo} />
        ) : (
          <div data-swipe-surface className="flex-1 touch-pan-y touch-pinch-zoom overflow-y-auto pb-24 [scrollbar-gutter:stable] md:pb-0">
            {renderPage(page)}
          </div>
        )}
        {peek && (
          <div data-swipe-peek aria-hidden inert className="pointer-events-none absolute inset-0 overflow-hidden bg-background" style={{ transform: "translate3d(100vw, 0, 0)" }}>
            <div className="h-full overflow-hidden pb-24">
              <PreviewContext.Provider value={{ tab: peek.tab || null }}>{renderPage(page, { preview: true, tab: peek.tab })}</PreviewContext.Provider>
            </div>
          </div>
        )}
        </div>
      </main>
      </div>
      <Fab page={page} isAdmin={isAdmin} onNavigate={goTo} />
      <SwipeNav onPeek={(p) => startTransition(() => setPeek(p))} />
      <ContextMenuLayer atHome={page === "dashboard"} page={meta.title} onHome={() => goTo("dashboard")} onSearch={() => setPaletteOpen(true)} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} services={services} isAdmin={isAdmin} onNavigate={goTo} />
    </div>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <AppShell />
      </ConfirmProvider>
    </ToastProvider>
  )
}

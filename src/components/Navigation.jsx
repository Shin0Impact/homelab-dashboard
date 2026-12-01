import React, { useState, useMemo, useEffect } from "react"
import { useSelector } from "react-redux"
import { LogoMark } from "./Logo"
import { motion, AnimatePresence } from "framer-motion"
import {
  LayoutDashboard, Sliders, Layers, Activity, Settings as SettingsIcon,
  LogOut, HardDrive, SquareTerminal, Box, Store, FolderOpen, MoreHorizontal, X, Network, Search,
} from "lucide-react"
import { StatusDot as Led } from "./UIHelpers"
import { usePageChrome } from "../lib/pageChrome"

export const NAV = [
  { key: "dashboard", label: "Home", icon: LayoutDashboard },
  { key: "containers", label: "Containers", icon: Box, group: "Apps" },
  { key: "manage", label: "Services", icon: Sliders, group: "Apps" },
  { key: "stacks", label: "Stacks", icon: Layers, group: "Apps" },
  { key: "apps", label: "App Store", icon: Store, group: "Apps" },
  { key: "network", label: "Network", icon: Network, group: "System" },
  { key: "storage", label: "Storage", icon: HardDrive, group: "System" },
  { key: "files", label: "Files", icon: FolderOpen, group: "System" },
  { key: "ssh", label: "SSH", icon: SquareTerminal, group: "System" },
  { key: "metrics", label: "Metrics", icon: Activity, group: "System" },
  { key: "settings", label: "Settings", icon: SettingsIcon, group: "System" },
]
// Shown in the phone's bottom bar; the rest live under "More".
// The pages this server has switched on (SSH is opt-in in Settings).
export function useNav() {
  const ssh = useSelector((s) => s.settings.features?.ssh === true)
  return useMemo(() => NAV.filter((n) => n.key !== "ssh" || ssh), [ssh])
}

const PRIMARY = ["dashboard", "stacks", "apps", "files"]
export const SWIPE_PAGES = PRIMARY

export { Led as StatusDot }

function connectionLabel() {
  const h = typeof window !== "undefined" ? window.location.hostname : ""
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) || h.endsWith(".ts.net")) return "via Tailscale"
  if (h === "localhost" || h === "127.0.0.1" || h === "::1") return "this machine"
  return "local network"
}

export function Topbar({ title, subtitle, onSearch }) {
  const { count } = usePageChrome()
  return (
    <header className="sticky top-0 z-20 flex h-14 w-full items-center justify-between border-b border-border bg-background px-6">
      <div className="flex items-baseline gap-3">
        <h1 className="text-lg font-semibold leading-none">{title}</h1>
        {count != null && <span className="text-sm tabular-nums text-muted-foreground">{count}</span>}
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-4 text-sm text-muted-foreground">
        {onSearch && (
          <button onClick={onSearch} className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 hover:bg-secondary">
            <Search className="h-3.5 w-3.5" /> Search <kbd className="rounded border border-border px-1 text-[11px]">Ctrl K</kbd>
          </button>
        )}
        <span className="flex items-center gap-2"><Led online />{connectionLabel()}</span>
      </div>
    </header>
  )
}

function Wordmark({ onHome }) {
  return (
    <button onClick={onHome} aria-label="Homelab OS, go to Home" className="flex items-center gap-2 rounded-md text-xl font-semibold leading-none">
      <LogoMark className="h-7 w-7 shrink-0" />
      <span>Homelab<span className="text-primary"> OS</span></span>
    </button>
  )
}

export function Sidebar({ user, current, onNavigate, onLogout, onSearch }) {
  const nav = useNav()
  const [moreOpen, setMoreOpen] = useState(false)
  // The Android back button / gesture closes the More sheet instead of leaving the page.
  const openMore = () => { window.history.pushState({ moreMenu: true }, ""); setMoreOpen(true) }
  const closeMore = (then) => {
    if (window.history.state?.moreMenu) {
      if (then) {
        const done = () => { window.removeEventListener("popstate", done); then() }
        window.addEventListener("popstate", done)
      }
      window.history.back()
    } else { setMoreOpen(false); then?.() }
  }
  useEffect(() => {
    const onPop = () => { if (!window.history.state?.moreMenu) setMoreOpen(false) }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])
  const name = user?.username || "admin"
  const conn = useMemo(connectionLabel, [])

  const NavButton = ({ item, onSelect, big = false }) => {
    const Icon = item.icon
    const active = current === item.key
    return (
      <button
        onClick={() => onSelect(item.key)}
        aria-current={active ? "page" : undefined}
        className={`flex w-[calc(100%-1rem)] items-center gap-3 mx-2 rounded-lg px-3 text-left transition-colors ${big ? "py-4 text-lg" : "py-2 text-[15px]"} ${
          active
            ? "bg-secondary text-foreground"
            : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
        }`}
      >
        <Icon className={`h-4 w-4 ${active ? "text-primary" : ""}`} />
        {item.label}
      </button>
    )
  }

  return (
    <>
      {/* Phone: slim top bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-background px-4 py-3 md:hidden">
        <Wordmark onHome={() => onNavigate("dashboard")} />
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {onSearch && <button onClick={onSearch} aria-label="Search" className="p-1"><Search className="h-5 w-5" /></button>}
          <span className="flex items-center gap-2"><Led online /> {conn}</span>
        </div>
      </div>

      {/* Phone: bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main">
        {nav.filter((n) => PRIMARY.includes(n.key)).map((item) => {
          const Icon = item.icon
          const active = current === item.key
          return (
            <button
              key={item.key}
              onClick={() => onNavigate(item.key)}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${active ? "text-primary" : "text-muted-foreground"}`}
            >
              <Icon className="h-5 w-5" />
              {item.label}
            </button>
          )
        })}
        <button
          onClick={openMore}
          className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${PRIMARY.includes(current) ? "text-muted-foreground" : "text-primary"}`}
        >
          <MoreHorizontal className="h-5 w-5" />
          More
        </button>
      </nav>

      <AnimatePresence>
        {moreOpen && (
          <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="More">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/60" onClick={() => closeMore()} />
            <motion.div
              initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
              transition={{ type: "tween", duration: 0.2 }}
              className="absolute inset-x-0 bottom-0 flex h-[75dvh] flex-col rounded-t-2xl border-t border-border bg-card pb-[env(safe-area-inset-bottom)]"
            >
              <div className="flex shrink-0 items-center justify-between px-5 py-4">
                <span className="text-sm text-muted-foreground">Signed in as {name}</span>
                <button onClick={() => closeMore()} aria-label="Close" className="p-1 text-muted-foreground"><X className="h-5 w-5" /></button>
              </div>
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-2">
                {nav.filter((n) => !PRIMARY.includes(n.key)).map((item) => (
                  <NavButton key={item.key} item={item} big onSelect={(k) => closeMore(() => onNavigate(k))} />
                ))}
                <button onClick={() => closeMore(onLogout)} className="mt-auto flex w-full items-center gap-3 border-t border-border px-5 py-4 text-left text-lg text-muted-foreground">
                  <LogOut className="h-5 w-5" /> Sign out
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Desktop sidebar */}
      <aside className="hidden h-svh w-56 shrink-0 flex-col self-start border-r border-border bg-sidebar md:sticky md:top-0 md:flex">
        <div className="px-4 pb-5 pt-5"><Wordmark onHome={() => onNavigate("dashboard")} /></div>
        <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto" aria-label="Main">
          {nav.map((item, i) => (
            <React.Fragment key={item.key}>
              {item.group && item.group !== nav[i - 1]?.group && <p className="px-5 pb-1 pt-4 text-xs text-muted-foreground">{item.group}</p>}
              <NavButton item={item} onSelect={onNavigate} />
            </React.Fragment>
          ))}
        </nav>
        <div className="shrink-0 space-y-1 border-t border-border p-4 text-sm">
          <div className="flex items-center justify-between">
            <span className="truncate font-medium">{name}</span>
            <button onClick={onLogout} className="text-muted-foreground hover:text-foreground" title="Sign out" aria-label="Sign out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><Led online /> {conn}</div>
        </div>
      </aside>
    </>
  )
}

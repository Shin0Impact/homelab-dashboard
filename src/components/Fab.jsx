import React, { useEffect, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Plus, Layers, Store, Upload, FolderPlus, RefreshCw } from "lucide-react"
import { usePageChrome, runOnPage } from "../lib/pageChrome"

// One round + button, on every screen, replaces the "New stack / Install / Upload"
// buttons. The page adds its own actions on top. It slides away while you scroll
// down and comes back on the way up.

// The page itself scrolls on a phone (not an inner box), but a scroll listener in
// the capture phase also covers the case where a tall inner container scrolls.
// Hides after ~24px of steady downward scrolling and shows after ~10px upward, so
// small jitters (address bar resizing, rubber-banding) never make it flicker.
function useScrollHide() {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    let last = window.scrollY
    let run = 0 // + going down, - going up
    const onScroll = (e) => {
      const t = e.target
      const isDoc = t === document || t === document.documentElement || t === document.body
      if (!isDoc && !(t.clientHeight > window.innerHeight * 0.5)) return // small scrolling lists
      const top = isDoc ? window.scrollY : t.scrollTop
      const max = (isDoc ? document.documentElement.scrollHeight - window.innerHeight : t.scrollHeight - t.clientHeight)
      const delta = top - last
      last = top
      if (top < 16) { run = 0; setHidden(false); return }
      if (top > max - 2 || top < 0) return // bounce at the very bottom or top
      run = Math.sign(delta) === Math.sign(run) ? run + delta : delta
      if (run > 24) setHidden(true)
      else if (run < -10) setHidden(false)
    }
    document.addEventListener("scroll", onScroll, { passive: true, capture: true })
    return () => document.removeEventListener("scroll", onScroll, { capture: true })
  }, [])
  return hidden
}

export function Fab({ page, isAdmin, onNavigate }) {
  const [open, setOpen] = useState(false)
  const hidden = useScrollHide()
  const chrome = usePageChrome()
  const first = useRef(null)

  // The Android back button / gesture closes the menu instead of leaving the page.
  const openMenu = () => { window.history.pushState({ fabMenu: true }, ""); setOpen(true) }
  const close = (then) => {
    if (window.history.state?.fabMenu) {
      if (then) {
        const done = () => { window.removeEventListener("popstate", done); then() }
        window.addEventListener("popstate", done)
      }
      window.history.back()
    } else { setOpen(false); then?.() }
  }
  useEffect(() => {
    const onPop = () => { if (!window.history.state?.fabMenu) setOpen(false) }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])
  useEffect(() => { if (open) close() }, [page]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (hidden && open) close() }, [hidden]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === "Escape" && close()
    window.addEventListener("keydown", onKey)
    first.current?.focus()
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  if (!isAdmin) return null

  const run = (fn) => () => close(fn)
  const there = (label, target) => () => { runOnPage(label); onNavigate(target) }
  const generic = [
    { label: "New stack", icon: Layers, go: there("New stack", "stacks") },
    { label: "Install an app", icon: Store, go: () => onNavigate("apps") },
    { label: "Upload", icon: Upload, go: there("Upload", "files") },
    { label: "New folder", icon: FolderPlus, go: there("New folder", "files") },
    { label: "Check for updates", icon: RefreshCw, go: () => onNavigate("maintenance") },
  ]
  const own = chrome.actions
  const items = [...own, ...generic.filter((g) => !own.some((o) => o.label.toLowerCase() === g.label.toLowerCase()))]

  return (
    <div>
      {open && <div className="fixed inset-0 z-40 bg-black/50" onClick={() => close()} />}
      {/* Sits under the bottom bar (z-30 vs its z-40) so hiding slides it down behind the bar. */}
      <div
        className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 flex flex-col items-end gap-3 md:bottom-8 md:right-8 ${open ? "z-50" : "z-30"} ${hidden ? "pointer-events-none" : ""}`}
        style={{
          transform: hidden ? "translate3d(0, calc(8.5rem + env(safe-area-inset-bottom)), 0)" : "translate3d(0, 0, 0)",
          opacity: hidden ? 0 : 1,
          transition: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "none" : "transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms",
          willChange: "transform",
        }}
      >
        <AnimatePresence>
          {open && (
            <motion.ul
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.15 }}
              className="min-w-52 overflow-hidden rounded-2xl border border-border bg-card shadow-lg" role="menu"
            >
              {items.map((it, i) => (
                <li key={it.label} role="none">
                  <button ref={i === 0 ? first : null} role="menuitem" onClick={run(it.go)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] hover:bg-secondary">
                    <it.icon className="h-4 w-4 text-primary" /> {it.label}
                  </button>
                </li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
        <button
          onClick={() => (open ? close() : openMenu())}
          aria-label={open ? "Close menu" : "Create or add"}
          aria-expanded={open}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg active:scale-95"
        >
          <Plus className={`h-7 w-7 transition-transform duration-200 ${open ? "rotate-45" : ""}`} />
        </button>
      </div>
    </div>
  )
}

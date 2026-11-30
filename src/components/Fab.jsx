import React, { useEffect, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Plus, Layers, Store, Upload, FolderPlus, RefreshCw } from "lucide-react"

// Phone only. One round + button replaces the "New stack / Install / Upload"
// buttons. It slides away while you scroll down and comes back on the way up.
export const FAB_EVENT = "homelab:fab"

// The page itself scrolls on a phone (not an inner box), but a scroll listener in
// the capture phase also covers the case where a tall inner container scrolls.
function useScrollHide() {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    let last = 0
    const onScroll = (e) => {
      const t = e.target
      const isDoc = t === document || t === document.documentElement || t === document.body
      if (!isDoc && !(t.clientHeight > window.innerHeight * 0.5)) return // ignore small scrolling lists
      const top = isDoc ? window.scrollY : t.scrollTop
      if (top < 16) setHidden(false)
      else if (top - last > 8) setHidden(true)
      else if (last - top > 8) setHidden(false)
      last = top
    }
    document.addEventListener("scroll", onScroll, { passive: true, capture: true })
    return () => document.removeEventListener("scroll", onScroll, { capture: true })
  }, [])
  return hidden
}

export function Fab({ page, isAdmin, onNavigate }) {
  const [open, setOpen] = useState(false)
  const hidden = useScrollHide()
  const first = useRef(null)

  useEffect(() => { setOpen(false) }, [page])
  useEffect(() => { if (hidden) setOpen(false) }, [hidden])
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === "Escape" && setOpen(false)
    window.addEventListener("keydown", onKey)
    first.current?.focus()
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  if (!isAdmin) return null

  const run = (fn) => () => { setOpen(false); fn() }
  const onFiles = page === "files"
  const items = [
    { label: "New stack", icon: Layers, go: () => onNavigate("stacks", "new") },
    { label: "Install an app", icon: Store, go: () => onNavigate("apps") },
    { label: "Upload files", icon: Upload, go: () => (onFiles ? window.dispatchEvent(new CustomEvent(FAB_EVENT, { detail: "upload" })) : onNavigate("files")) },
    onFiles && { label: "New folder", icon: FolderPlus, go: () => window.dispatchEvent(new CustomEvent(FAB_EVENT, { detail: "new-folder" })) },
    { label: "Check for updates", icon: RefreshCw, go: () => onNavigate("maintenance") },
  ].filter(Boolean)

  return (
    <div className="md:hidden">
      {open && <div className="fixed inset-0 z-40 bg-black/50" onClick={() => setOpen(false)} />}
      <div
        className={`fixed right-4 z-40 flex flex-col items-end gap-3 transition-[transform,opacity] duration-200 motion-reduce:transition-none ${hidden ? "pointer-events-none translate-y-24 opacity-0" : ""}`}
        style={{ bottom: "calc(4.75rem + env(safe-area-inset-bottom))" }}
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
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? "Close menu" : "Create or add"}
          aria-expanded={open}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg active:scale-95"
        >
          <Plus className={`h-7 w-7 transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-45" : ""}`} />
        </button>
      </div>
    </div>
  )
}

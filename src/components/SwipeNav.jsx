import { useEffect, useRef } from "react"
import { canSwipeTabs, swipeTabs } from "../lib/swipe"

// Phone only: drag sideways and the page follows your finger. Let go past a short
// distance and it slides to the next bottom bar page (or the next tab, on pages
// with tabs). With nowhere to go it resists and springs back.
export function SwipeNav({ page, pages, onNavigate }) {
  const now = useRef({})
  now.current = { page, pages, onNavigate }

  useEffect(() => {
    let start = null
    let drag = false
    const blocked = "input, textarea, select, [contenteditable], .xterm, [data-no-swipe], [role=dialog], [role=menu], pre, iframe, video, canvas"
    const surface = () => document.querySelector("[data-swipe-surface]")
    const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    const scrollsSideways = (el) => {
      for (; el && el !== document.body; el = el.parentElement) {
        if (/(auto|scroll)/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 2) return true
      }
      return false
    }
    const target = (dir) => {
      if (canSwipeTabs(dir)) return "tab"
      const { page: cur, pages: order } = now.current
      return order.includes(cur) && order[order.indexOf(cur) + dir] ? "page" : null
    }
    const set = (el, x, ms) => {
      el.style.transition = ms ? `transform ${ms}ms cubic-bezier(0.22, 1, 0.36, 1)` : "none"
      el.style.transform = x ? `translate3d(${x}px, 0, 0)` : ""
    }
    const reset = (el) => { el.style.transition = ""; el.style.transform = "" }

    const down = (e) => {
      start = null
      drag = false
      if (e.touches.length !== 1 || !window.matchMedia("(max-width: 767px)").matches) return
      const { clientX: x, clientY: y } = e.touches[0]
      // The edges belong to the system back gesture.
      if (x < 24 || x > window.innerWidth - 24) return
      if (e.target.closest?.(blocked) || scrollsSideways(e.target)) return
      start = { x, y, at: Date.now() }
    }
    const move = (e) => {
      if (!start || e.touches.length !== 1) return
      const el = surface()
      if (!el || reduced()) return
      const dx = e.touches[0].clientX - start.x
      const dy = e.touches[0].clientY - start.y
      if (!drag) {
        if (Math.abs(dx) < 12) return
        if (Math.abs(dx) < Math.abs(dy) * 1.5) { start = null; return } // a scroll, not a swipe
        drag = true
      }
      const dir = dx < 0 ? 1 : -1
      set(el, target(dir) ? dx : dx * 0.25, 0)
    }
    const up = (e) => {
      if (!start) return
      const s = start
      const wasDrag = drag
      start = null
      drag = false
      const el = surface()
      const t = e.changedTouches[0]
      const dx = t.clientX - s.x
      const dy = t.clientY - s.y
      const dir = dx < 0 ? 1 : -1
      const far = Math.abs(dx) > Math.min(110, window.innerWidth * 0.3) || (Math.abs(dx) > 50 && Date.now() - s.at < 250)
      const ok = far && Math.abs(dx) >= Math.abs(dy) * 2 && Date.now() - s.at < 1500 && !window.getSelection?.().toString() && target(dir)
      if (!ok) { if (el && wasDrag) { set(el, 0, 220); setTimeout(() => reset(el), 240) } return }
      const go = () => {
        if (target(dir) === "tab") swipeTabs(dir)
        else { const { page: cur, pages: order, onNavigate: nav } = now.current; nav(order[order.indexOf(cur) + dir]) }
      }
      if (!el || reduced()) { go(); return }
      // Slide the old page out, swap, and slide the new one in from the other side.
      set(el, -dir * window.innerWidth, 140)
      setTimeout(() => {
        go()
        set(el, dir * window.innerWidth * 0.4, 0)
        void el.offsetWidth
        set(el, 0, 220)
        setTimeout(() => reset(el), 240)
      }, 140)
    }
    const cancel = () => { start = null; if (drag) { const el = surface(); if (el) { set(el, 0, 200); setTimeout(() => reset(el), 220) } } drag = false }

    document.addEventListener("touchstart", down, { passive: true })
    document.addEventListener("touchmove", move, { passive: true })
    document.addEventListener("touchend", up, { passive: true })
    document.addEventListener("touchcancel", cancel, { passive: true })
    return () => {
      document.removeEventListener("touchstart", down)
      document.removeEventListener("touchmove", move)
      document.removeEventListener("touchend", up)
      document.removeEventListener("touchcancel", cancel)
    }
  }, [])

  return null
}

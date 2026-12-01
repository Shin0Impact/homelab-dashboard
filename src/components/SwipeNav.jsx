import { useEffect, useRef } from "react"
import { canSwipeTabs, peekableTabs, swipeTabs } from "../lib/swipe"

// Phone only: drag sideways and the page follows your finger. Let go past a short
// distance and it slides to the next bottom bar page (or the next tab, on pages
// with tabs). With nowhere to go it resists and springs back.
export function SwipeNav({ page, pages, onNavigate, onPeek }) {
  const now = useRef({})
  now.current = { page, pages, onNavigate, onPeek }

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
    const reset = (el) => { el.style.transition = ""; el.style.transform = ""; el.style.willChange = "" }
    const peekEl = () => document.querySelector("[data-swipe-peek]")
    let peeking = null // "<dir>" while a preview is mounted
    // Mount the page or tab that sits beside this one so it slides in with the finger.
    const peekFor = (dir) => {
      if (peeking === dir) return
      peeking = dir
      const { page: cur, pages: order, onPeek: peek } = now.current
      const tab = peekableTabs(dir)
      if (tab) return peek?.({ page: cur, tab })
      if (canSwipeTabs(dir)) return peek?.(null)
      const next = order.includes(cur) ? order[order.indexOf(cur) + dir] : null
      peek?.(next ? { page: next } : null)
    }
    const endPeek = (later = 0) => {
      peeking = null
      if (later) setTimeout(() => now.current.onPeek?.(null), later)
      else now.current.onPeek?.(null)
    }
    // Touch events can arrive faster than the screen refreshes: keep only the latest
    // position and move the pages once per frame.
    let frame = null
    let raf = 0
    const paint = () => {
      raf = 0
      if (!frame) return
      const { el, dir, dx, can } = frame
      frame = null
      el.style.willChange = "transform"
      set(el, can ? dx : dx * 0.25, 0)
      if (can) placePeek(dir, dx, 0)
    }
    const flush = () => { if (raf) cancelAnimationFrame(raf); raf = 0; frame = null }
    const placePeek = (dir, x, ms) => {
      const p = peekEl()
      if (!p) return
      p.style.willChange = "transform"
      p.style.transition = ms ? `transform ${ms}ms cubic-bezier(0.22, 1, 0.36, 1)` : "none"
      p.style.transform = `translate3d(${x + dir * window.innerWidth}px, 0, 0)`
    }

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
      const can = target(dir)
      if (can) peekFor(dir)
      else if (peeking) endPeek()
      frame = { el, dir, dx, can }
      if (!raf) raf = requestAnimationFrame(paint)
    }
    const up = (e) => {
      if (!start) return
      flush()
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
      if (!ok) {
        if (el && wasDrag) { set(el, 0, 220); if (peeking) placePeek(peeking, 0, 220); setTimeout(() => { reset(el); endPeek() }, 240) }
        return
      }
      const go = () => {
        if (target(dir) === "tab") swipeTabs(dir)
        else { const { page: cur, pages: order, onNavigate: nav } = now.current; nav(order[order.indexOf(cur) + dir]) }
      }
      if (!el || reduced()) { go(); endPeek(); return }
      const W = window.innerWidth
      if (peekEl() && peeking === dir) {
        // The next page is already beside this one: finish the slide, then hand over.
        set(el, -dir * W, 200)
        const p = peekEl()
        p.style.transition = "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)"
        p.style.transform = "translate3d(0, 0, 0)"
        setTimeout(() => {
          go()
          reset(el)
          // Leave the preview up while the real page mounts so nothing flashes.
          endPeek(280)
        }, 210)
        return
      }
      // No preview for this one (a page with state we must not duplicate): swap at once,
      // slide a copy of the old content out and the new content in together.
      const clip = el.parentElement
      const ghost = el.cloneNode(true)
      ghost.removeAttribute("data-swipe-surface")
      ghost.style.cssText = `position:absolute;inset:0;pointer-events:none;transform:${el.style.transform || "none"};transition:none`
      clip.insertBefore(ghost, el)
      go()
      set(el, dir * W, 0)
      void el.offsetWidth
      ghost.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)"
      ghost.style.transform = `translate3d(${-dir * W}px, 0, 0)`
      set(el, 0, 220)
      setTimeout(() => { ghost.remove(); reset(el) }, 240)
    }
    const cancel = () => { flush(); start = null; if (drag) { const el = surface(); if (el) { set(el, 0, 200); setTimeout(() => { reset(el); endPeek() }, 220) } } drag = false }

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

import { useEffect, useRef } from "react"
import { swipeTabs } from "../lib/swipe"

// Phone only: swipe sideways to move through the bottom bar pages. If the page has
// tabs, the swipe moves through those first.
export function SwipeNav({ page, pages, onNavigate }) {
  const now = useRef({})
  now.current = { page, pages, onNavigate }

  useEffect(() => {
    let start = null
    const blocked = "input, textarea, select, [contenteditable], .xterm, [data-no-swipe], [role=dialog], [role=menu], pre, iframe, video, canvas"
    const scrollsSideways = (el) => {
      for (; el && el !== document.body; el = el.parentElement) {
        if (/(auto|scroll)/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 2) return true
      }
      return false
    }
    const down = (e) => {
      start = null
      if (e.touches.length !== 1 || !window.matchMedia("(max-width: 767px)").matches) return
      const { clientX: x, clientY: y } = e.touches[0]
      // The edges belong to the system back gesture.
      if (x < 24 || x > window.innerWidth - 24) return
      if (e.target.closest?.(blocked) || scrollsSideways(e.target)) return
      start = { x, y, at: Date.now() }
    }
    const up = (e) => {
      if (!start) return
      const s = start
      start = null
      const t = e.changedTouches[0]
      const dx = t.clientX - s.x
      const dy = t.clientY - s.y
      if (Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - s.at > 700) return
      if (window.getSelection?.().toString()) return
      const dir = dx < 0 ? 1 : -1
      if (swipeTabs(dir)) return
      const { page: cur, pages: order, onNavigate: go } = now.current
      const next = order[order.indexOf(cur) + dir]
      if (order.includes(cur) && next) go(next)
    }
    document.addEventListener("touchstart", down, { passive: true })
    document.addEventListener("touchend", up, { passive: true })
    return () => {
      document.removeEventListener("touchstart", down)
      document.removeEventListener("touchend", up)
    }
  }, [])

  return null
}

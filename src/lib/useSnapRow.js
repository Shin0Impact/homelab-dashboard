import { useEffect, useLayoutEffect, useRef } from "react"

// Shared behaviour of a row of full-width panes that snap sideways. The row is never
// rebuilt: it stays put and only the active key changes. A swipe is committed once the
// scrolling has stopped and the finger is up; a change made elsewhere (a tap on the
// tab bar) scrolls the row to match.
export function useSnapRow(keys, active, onChange, log) {
  const ref = useRef(null)
  const touching = useRef(false)
  const fromScroll = useRef(false)
  const timer = useRef(0)
  const index = Math.max(0, keys.indexOf(active))
  const now = useRef({})
  now.current = { keys, active, onChange, index }

  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

  // First paint: start on the active pane. Rotating the phone changes the width, so follow it.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const go = () => { el.scrollLeft = now.current.index * el.clientWidth }
    go()
    const ro = new ResizeObserver(go)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // A tap on the tab bar or bottom bar: scroll there. A swipe already got there.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (fromScroll.current) { fromScroll.current = false; return }
    const x = index * el.clientWidth
    if (Math.abs(el.scrollLeft - x) < 2) return
    el.scrollTo({ left: x, behavior: reduced() ? "auto" : "smooth" })
  }, [index])

  const commit = () => {
    const el = ref.current
    if (!el || !el.clientWidth || touching.current) return
    const { keys: ks, active: cur, onChange: set } = now.current
    const k = ks[Math.round(el.scrollLeft / el.clientWidth)]
    log?.(`settled on ${k || "?"} (was ${cur}) x=${Math.round(el.scrollLeft)}/${el.clientWidth}`)
    if (k && k !== cur) { fromScroll.current = true; set(k) }
  }
  const settle = () => { clearTimeout(timer.current); timer.current = setTimeout(commit, 90) }
  useEffect(() => () => clearTimeout(timer.current), [])

  return {
    ref,
    handlers: {
      onScroll: settle,
      onTouchStart: () => { touching.current = true },
      onTouchEnd: () => { touching.current = false; settle() },
      onTouchCancel: () => { touching.current = false; settle() },
    },
  }
}

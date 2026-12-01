import { useEffect, useState } from "react"

const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 600 }) : setTimeout(fn, 200))
const stopIdle = (id) => (window.cancelIdleCallback ? window.cancelIdleCallback(id) : clearTimeout(id))

// Which panes of a swipe row have been drawn. The active one is always drawn; the
// rest are added one at a time while the browser is idle, nearest first, and stay
// drawn, so a swipe never lands on an empty pane.
export function useMounted(keys, active) {
  const [mounted, setMounted] = useState(() => new Set([active]))
  const id = keys.join("|")
  useEffect(() => {
    setMounted((m) => (m.has(active) ? m : new Set(m).add(active)))
    const at = keys.indexOf(active)
    const queue = keys.filter((k) => k !== active).sort((a, b) => Math.abs(keys.indexOf(a) - at) - Math.abs(keys.indexOf(b) - at))
    let handle
    const next = () => {
      const k = queue.shift()
      if (k === undefined) return
      setMounted((m) => (m.has(k) ? m : new Set(m).add(k)))
      handle = idle(next)
    }
    handle = idle(next)
    return () => stopIdle(handle)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, active])
  return mounted
}

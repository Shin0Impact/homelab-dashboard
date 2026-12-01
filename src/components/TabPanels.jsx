import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
import { PreviewContext } from "../lib/preview"
import { usePhone } from "../lib/usePhone"

const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 150))
const stopIdle = (id) => (window.cancelIdleCallback ? window.cancelIdleCallback(id) : clearTimeout(id))

// The content under a tab bar. On a phone every tab is a pane in a native
// scroll-snap row, so a swipe moves between tabs and the tab bar follows.
// On a larger screen it is just the active tab.
export function TabPanels({ keys, value, onChange, render }) {
  const phone = usePhone()
  if (!phone || keys.length < 2) return render(value)
  return <Row keys={keys} value={value} onChange={onChange} render={render} />
}

function Row({ keys, value, onChange, render }) {
  const ref = useRef(null)
  const active = Math.max(0, keys.indexOf(value))
  const [warm, setWarm] = useState(false)
  const fromScroll = useRef(false)
  const touching = useRef(false)
  const timer = useRef(0)

  useEffect(() => { window.__swipeLog?.(`TabPanels row mounted: ${keys.join(",")} active=${value}`) }, [])

  // Neighbouring tabs are drawn once the browser is idle, and stay drawn.
  useEffect(() => {
    const id = idle(() => setWarm(true))
    return () => stopIdle(id)
  }, [])

  // A tap on the tab bar scrolls to that pane; a swipe already got there.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (fromScroll.current) { fromScroll.current = false; return }
    const x = active * el.clientWidth
    if (Math.abs(el.scrollLeft - x) < 2) return
    el.scrollTo({ left: x, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
  }, [active])

  const commit = () => {
    const el = ref.current
    if (!el || !el.clientWidth || touching.current) return
    const k = keys[Math.round(el.scrollLeft / el.clientWidth)]
    window.__swipeLog?.(`tabs settled on ${k || "?"} (was ${value}) x=${Math.round(el.scrollLeft)}/${el.clientWidth}`)
    if (k && k !== value) { fromScroll.current = true; onChange(k) }
  }
  const settle = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(commit, 90)
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  return (
    <div
      ref={ref}
      onScroll={settle}
      onTouchStart={() => { touching.current = true }}
      onTouchEnd={() => { touching.current = false; settle() }}
      onTouchCancel={() => { touching.current = false; settle() }}
      className="flex snap-x snap-mandatory items-start overflow-x-auto overflow-y-hidden [overflow-anchor:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {keys.map((k, i) => {
        const current = k === value
        const near = Math.abs(i - active) <= 1
        return (
          <div key={k} inert={!current} aria-hidden={!current} className="w-full shrink-0 basis-full snap-center snap-always">
            <PreviewContext.Provider value={current ? null : { tab: k }}>
              {current || (warm && near) ? render(k) : null}
            </PreviewContext.Provider>
          </div>
        )
      })}
    </div>
  )
}

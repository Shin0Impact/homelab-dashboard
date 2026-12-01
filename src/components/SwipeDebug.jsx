import React, { useEffect, useRef, useState } from "react"

// Open the app with ?swipedebug=1 to see what the page is doing while you swipe.
// It records touches, scrolls, slow frames and which element is eating the gesture.
const on = typeof location !== "undefined" && /[?&]swipedebug\b/.test(location.search)

const describe = (el) => {
  const cs = getComputedStyle(el)
  const tag = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${typeof el.className === "string" && el.className ? `.${el.className.split(/\s+/)[0]}` : ""}`
  const bits = []
  if (cs.touchAction !== "auto") bits.push(`touch-action:${cs.touchAction}`)
  if (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth) bits.push("x-scroll")
  if (cs.scrollSnapType !== "none") bits.push(`snap:${cs.scrollSnapType}`)
  if (cs.overscrollBehaviorX !== "auto") bits.push(`overscroll-x:${cs.overscrollBehaviorX}`)
  return bits.length ? `${tag}[${bits.join(" ")}]` : null
}

export function SwipeDebug() {
  const [lines, setLines] = useState([])
  const buf = useRef([])
  const push = (t) => {
    buf.current = [...buf.current.slice(-40), `${(performance.now() / 1000).toFixed(2)} ${t}`]
    setLines(buf.current)
  }
  useEffect(() => {
    if (!on) return
    window.__swipeLog = push
    const counts = { move: 0, scroll: 0 }
    let slow = 0
    let last = performance.now()
    let raf
    const tick = (now) => {
      if (now - last > 50) slow++
      last = now
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const start = (e) => {
      counts.move = 0; counts.scroll = 0; slow = 0
      const chain = []
      for (let el = e.target; el && el !== document.documentElement; el = el.parentElement) { const d = describe(el); if (d) chain.push(d) }
      push(`touchstart  ${chain.slice(0, 5).join(" < ") || "no special ancestors"}`)
    }
    const move = () => { counts.move++ }
    const end = () => push(`touchend  moves=${counts.move} scrolls=${counts.scroll} slowFrames=${slow}`)
    const scroll = (e) => {
      counts.scroll++
      const t = e.target
      if (t && t.scrollLeft !== undefined && counts.scroll % 10 === 1) push(`scroll x=${Math.round(t.scrollLeft)} on ${describe(t) || t.tagName}`)
    }
    document.addEventListener("touchstart", start, { passive: true })
    document.addEventListener("touchmove", move, { passive: true })
    document.addEventListener("touchend", end, { passive: true })
    document.addEventListener("scroll", scroll, { capture: true, passive: true })
    let po
    try {
      po = new PerformanceObserver((l) => l.getEntries().forEach((x) => push(`long task ${Math.round(x.duration)}ms`)))
      po.observe({ entryTypes: ["longtask"] })
    } catch { /* not supported */ }
    push(`build ${typeof __BUILD__ === "string" ? __BUILD__ : "unknown"}`)
    push(`viewport ${innerWidth}x${innerHeight} dpr ${devicePixelRatio} ua ${navigator.userAgent.slice(-60)}`)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener("touchstart", start)
      document.removeEventListener("touchmove", move)
      document.removeEventListener("touchend", end)
      document.removeEventListener("scroll", scroll, { capture: true })
      po?.disconnect()
      delete window.__swipeLog
    }
  }, [])
  if (!on) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[100] max-h-[45vh] overflow-hidden bg-black/80 p-2 font-mono text-[10px] leading-tight text-green-300">
      {lines.slice(-14).map((l, i) => <div key={i} className="whitespace-pre-wrap break-all">{l}</div>)}
    </div>
  )
}

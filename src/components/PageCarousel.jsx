import React, { useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from "react"
import { PreviewContext } from "../lib/preview"

const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 150))
const stopIdle = (id) => (window.cancelIdleCallback ? window.cancelIdleCallback(id) : clearTimeout(id))

// Phone only. The bottom bar pages sit side by side in a native scroll-snap row,
// so the browser does the dragging and the neighbours are already there. When a
// swipe settles on another pane, that page becomes the current one.
export function PageCarousel({ page, pages, render, onNavigate }) {
  const ref = useRef(null)
  const i = pages.indexOf(page)
  const list = [pages[i - 1], page, pages[i + 1]].filter(Boolean)
  const [warm, setWarm] = useState(false)
  const ready = useDeferredValue(page) === page
  const seen = useRef(new Set())
  const touching = useRef(false)
  const timer = useRef(0)

  // Draw the neighbours once the browser has nothing better to do.
  useEffect(() => {
    const id = idle(() => setWarm(true))
    return () => stopIdle(id)
  }, [])

  useEffect(() => { window.__swipeLog?.(`PageCarousel active page=${page}`) }, [page])

  // The row is rebuilt around the new page: put it back in view without animating.
  useLayoutEffect(() => {
    const el = ref.current
    if (el) el.scrollLeft = list[0] === page ? 0 : el.clientWidth
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page])

  const commit = () => {
    const el = ref.current
    if (!el || !el.clientWidth || touching.current) return
    const next = list[Math.round(el.scrollLeft / el.clientWidth)]
    window.__swipeLog?.(`carousel settled on ${next || "?"} (was ${page}) x=${Math.round(el.scrollLeft)}/${el.clientWidth}`)
    if (next && next !== page) onNavigate(next)
  }
  const settle = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(commit, 90)
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  return (
    <div
      ref={ref}
      data-carousel
      onScroll={settle}
      onTouchStart={() => { touching.current = true }}
      onTouchEnd={() => { touching.current = false; settle() }}
      onTouchCancel={() => { touching.current = false; settle() }}
      className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [overflow-anchor:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {list.map((p) => {
        const current = p === page
        // Once a neighbour has been drawn it stays drawn, so swiping back is instant.
        const show = current || (warm && ready) || seen.current.has(p)
        if (show) seen.current.add(p)
        return (
          <div
            key={p}
            data-swipe-surface={current ? "" : undefined}
            inert={!current}
            aria-hidden={!current}
            className="h-full w-full shrink-0 basis-full snap-center snap-always overflow-y-auto pb-24 [scrollbar-gutter:stable]"
          >
            <PreviewContext.Provider value={current ? null : { tab: null }}>
              {show ? render(p, { preview: !current }) : null}
            </PreviewContext.Provider>
          </div>
        )
      })}
    </div>
  )
}

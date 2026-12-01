import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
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

  // Draw the neighbours once the browser has nothing better to do.
  useEffect(() => {
    setWarm(false)
    const id = idle(() => setWarm(true))
    return () => stopIdle(id)
  }, [page])

  // The row is rebuilt around the new page: put it back in view without animating.
  useLayoutEffect(() => {
    const el = ref.current
    if (el) el.scrollLeft = list[0] === page ? 0 : el.clientWidth
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page])

  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const settle = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const el = ref.current
      if (!el || !el.clientWidth) return
      const next = list[Math.round(el.scrollLeft / el.clientWidth)]
      if (next && next !== page) onNavigate(next)
    }, 90)
  }

  return (
    <div
      ref={ref}
      data-carousel
      onScroll={settle}
      className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [overflow-anchor:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {list.map((p) => {
        const current = p === page
        return (
          <div
            key={p}
            data-swipe-surface={current ? "" : undefined}
            inert={!current}
            aria-hidden={!current}
            className="h-full w-full shrink-0 basis-full snap-center snap-always overflow-y-auto pb-24 [scrollbar-gutter:stable]"
          >
            <PreviewContext.Provider value={current ? null : { tab: null }}>
              {current || warm ? render(p, { preview: !current }) : null}
            </PreviewContext.Provider>
          </div>
        )
      })}
    </div>
  )
}

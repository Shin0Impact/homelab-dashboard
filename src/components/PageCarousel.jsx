import React from "react"
import { PreviewContext } from "../lib/preview"
import { useMounted } from "../lib/useMounted"
import { useSnapRow } from "../lib/useSnapRow"

// Phone only. The bottom bar pages sit side by side in a native scroll-snap row, so
// the browser does the dragging. The row is never rebuilt, so you can swipe again at
// once, and every page is drawn in the background so none is ever empty.
export function PageCarousel({ page, pages, render, onNavigate }) {
  const mounted = useMounted(pages, page)
  const { ref, handlers } = useSnapRow(pages, page, onNavigate, (m) => window.__swipeLog?.(`pages ${m}`))
  return (
    <div
      ref={ref}
      data-carousel
      {...handlers}
      className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [overflow-anchor:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {pages.map((p) => {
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
              {current || mounted.has(p) ? render(p, { preview: !current }) : null}
            </PreviewContext.Provider>
          </div>
        )
      })}
    </div>
  )
}

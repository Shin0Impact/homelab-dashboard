import React from "react"
import { PreviewContext } from "../lib/preview"
import { usePhone } from "../lib/usePhone"
import { useMounted } from "../lib/useMounted"
import { useSnapRow } from "../lib/useSnapRow"

// The content under a tab bar. On a phone every tab is a pane in a native
// scroll-snap row, so a swipe moves between tabs and the tab bar follows.
// On a larger screen it is just the active tab.
export function TabPanels({ keys, value, onChange, render }) {
  const phone = usePhone()
  if (!phone || keys.length < 2) return render(value)
  return <Row keys={keys} value={value} onChange={onChange} render={render} />
}

function Row({ keys, value, onChange, render }) {
  const mounted = useMounted(keys, value)
  const { ref, handlers } = useSnapRow(keys, value, onChange, (m) => window.__swipeLog?.(`tabs ${m}`))
  return (
    <div
      ref={ref}
      {...handlers}
      className="flex snap-x snap-mandatory items-start overflow-x-auto overflow-y-hidden [overflow-anchor:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {keys.map((k) => {
        const current = k === value
        return (
          <div key={k} inert={!current} aria-hidden={!current} className={`w-full shrink-0 basis-full snap-center snap-always ${current ? "" : "max-h-[70vh] overflow-hidden"}`}>
            <PreviewContext.Provider value={current ? null : { tab: k }}>
              {mounted.has(k) ? render(k) : null}
            </PreviewContext.Provider>
          </div>
        )
      })}
    </div>
  )
}

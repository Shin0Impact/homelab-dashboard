import React, { useEffect, useRef } from "react"

// The one tab bar used everywhere: an underline under the active tab.
// tabs is a list of { key, label }.
export function Tabs({ tabs, value, onChange, small = false, className = "" }) {
  const strip = useRef(null)

  // Keep the active tab in view when the strip is wider than the screen. Only the strip
  // is scrolled, never the page around it.
  useEffect(() => {
    const el = strip.current
    const tab = el?.querySelector('[aria-selected="true"]')
    if (!el || !tab) return
    const left = tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2
    el.scrollTo({ left: Math.max(0, left), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
  }, [value])

  return (
    <div className={`border-b border-border ${className}`}>
      <div ref={strip} className="relative flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={value === t.key}
            onClick={() => onChange?.(t.key)}
            className={`shrink-0 border-b-2 font-medium ${small ? "h-8 px-3 text-xs" : "h-9 px-4 text-sm"} ${value === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  )
}

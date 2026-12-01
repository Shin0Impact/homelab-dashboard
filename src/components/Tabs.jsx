import React, { useEffect } from "react"
import { usePreview } from "../lib/preview"
import { registerSwipeTabs } from "../lib/swipe"

// The one tab bar used everywhere: an underline under the active tab.
// tabs is a list of { key, label }.
export function Tabs({ tabs, value, onChange, small = false, peek = false, className = "" }) {
  const preview = usePreview()
  const keys = tabs.map((t) => t.key)
  const id = keys.join("|")
  useEffect(() => {
    if (small || preview) return
    return registerSwipeTabs({ keys, value, peek, set: (k) => onChange?.(k) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, value, small, preview])
  // A preview of another tab shows that tab, nothing more.
  useEffect(() => {
    if (preview?.tab && preview.tab !== value) onChange?.(preview.tab)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview?.tab, value])
  return (
    <div className={`border-b border-border ${className}`}>
      <div className="flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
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

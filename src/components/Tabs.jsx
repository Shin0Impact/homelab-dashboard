import React from "react"

// The one tab bar used everywhere: an underline under the active tab.
// tabs is a list of { key, label }.
export function Tabs({ tabs, value, onChange, small = false, className = "" }) {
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
            className={`shrink-0 border-b-2 font-medium ${small ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm"} ${value === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  )
}

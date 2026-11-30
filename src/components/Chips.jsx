import React from "react"

// Category filter pills on a single scrolling row, shared by the store, Stacks and Manage.
export function Chips({ options, value, onChange }) {
  return (
    <div className="flex min-w-0 flex-nowrap gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {options.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={`inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-xs font-medium transition-colors ${value === c ? "border-primary/30 bg-primary/15 text-primary" : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"}`}
        >
          {c}
        </button>
      ))}
    </div>
  )
}

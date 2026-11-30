import React from "react"
import { Search } from "lucide-react"

// The strip at the top of a page: count and context on the left, search and
// actions on the right. Every control is the same height so rows line up.

export const toolBtn = (variant = "ghost") =>
  `inline-flex h-9 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
    {
      primary: "border-transparent bg-primary text-primary-foreground hover:bg-primary/90",
      active: "border-primary/30 bg-primary/15 text-primary",
      soft: "border-primary/30 bg-primary/15 text-primary hover:bg-primary/25",
      danger: "border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/20",
      ghost: "border-border bg-secondary/40 text-muted-foreground hover:text-foreground",
    }[variant]
  }`

export function Count({ children }) {
  return <span className="inline-flex h-7 items-center rounded-full border border-border bg-secondary/60 px-2.5 text-xs font-medium text-muted-foreground">{children}</span>
}

export function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="relative h-9 w-full sm:w-72">
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-9 w-full rounded-xl border border-border bg-input/40 pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus:border-primary/40 focus:ring-2 focus:ring-primary/20"
      />
    </div>
  )
}

export function Toolbar({ title, left, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-h-9 items-center gap-3">
        {title && <h2 className="text-xl font-bold tracking-tight md:hidden">{title}</h2>}
        {left}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

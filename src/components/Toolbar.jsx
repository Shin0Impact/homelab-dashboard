import React from "react"
import { Search } from "lucide-react"
import { usePageCount } from "../lib/pageChrome"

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

// One row on a computer: pills on the left, search fixed at the right. On a phone the
// title and count come first, then search, then the pills.
export function Toolbar({ title, count, pills, children }) {
  usePageCount(count)
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center">
      <h2 className="text-xl font-bold tracking-tight md:hidden">
        {title}
        {count != null && <span className="ml-2 text-sm font-normal text-muted-foreground">{count}</span>}
      </h2>
      {pills && <div className="min-w-0 md:order-1 md:flex-1">{pills}</div>}
      <div className="flex items-center gap-2 md:order-2 md:ml-auto">{children}</div>
    </div>
  )
}

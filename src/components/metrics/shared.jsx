import { setRateUnit, UNIT_LABEL } from "../../lib/rate"
import React from "react"
import { glass } from "./constants"

export function ChartCard({ title, subtitle, icon: Icon, action, children }) {
  return (
    <div className={`rounded-2xl p-4 sm:p-5 ${glass}`}>
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        {action}
      </div>
      <div className="w-full min-h-[200px]">{children}</div>
    </div>
  )
}

// Switches network speeds between megabits and megabytes per second.
export function UnitToggle({ unit }) {
  return (
    <div className="flex shrink-0 rounded-lg border border-border p-0.5 text-xs" role="group" aria-label="Speed unit">
      {["mbps", "mbs"].map((u) => (
        <button
          key={u}
          type="button"
          aria-pressed={unit === u}
          onClick={() => setRateUnit(u)}
          className={`rounded-md px-2.5 py-1 font-medium ${unit === u ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          {UNIT_LABEL[u]}
        </button>
      ))}
    </div>
  )
}

import React, { useState } from "react"
import { UpdatesTab } from "./maintenance/UpdatesTab"
import { ActivityTab } from "./maintenance/ActivityTab"

const TABS = [
  { key: "updates", label: "Updates" },
  { key: "activity", label: "Activity" },
]

export function Maintenance({ isAdmin }) {
  const [tab, setTab] = useState("updates")
  if (!isAdmin) return <p className="p-8 text-sm text-muted-foreground">Maintenance needs an Admin account.</p>
  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-6 md:p-8">
      <div className="flex gap-1 border-b border-border" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "updates" && <UpdatesTab />}
      {tab === "activity" && <ActivityTab />}
    </div>
  )
}

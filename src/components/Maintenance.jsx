import React, { useState } from "react"
import { UpdatesTab } from "./maintenance/UpdatesTab"
import { BackupsTab } from "./maintenance/BackupsTab"
import { SchedulesTab } from "./maintenance/SchedulesTab"
import { ActivityTab } from "./maintenance/ActivityTab"

const TABS = [
  { key: "updates", label: "Updates" },
  { key: "backups", label: "Backups" },
  { key: "schedules", label: "Schedules" },
  { key: "activity", label: "Activity" },
]

export function Maintenance({ isAdmin, initialTab, embedded = false }) {
  const [tab, setTab] = useState(TABS.some((t) => t.key === initialTab) ? initialTab : "updates")
  if (!isAdmin) return <p className="p-8 text-sm text-muted-foreground">Maintenance needs an Admin account.</p>
  return (
    <div className={embedded ? "space-y-5" : "mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-6 md:p-8"}>
      <div className="flex gap-1 border-b border-border" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "updates" && <UpdatesTab />}
      {tab === "backups" && <BackupsTab />}
      {tab === "schedules" && <SchedulesTab />}
      {tab === "activity" && <ActivityTab />}
    </div>
  )
}

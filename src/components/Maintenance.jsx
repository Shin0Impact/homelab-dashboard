import React from "react"
import { UpdatesTab } from "./maintenance/UpdatesTab"
import { BackupsTab } from "./maintenance/BackupsTab"
import { SchedulesTab } from "./maintenance/SchedulesTab"
import { ActivityTab } from "./maintenance/ActivityTab"

// The tabs that sit to the right of "General" on the Settings page.
export const MAINTENANCE_TABS = [
  { key: "updates", label: "Updates" },
  { key: "backups", label: "Backups" },
  { key: "schedules", label: "Schedules" },
  { key: "activity", label: "Activity" },
]

export function Maintenance({ tab }) {
  return (
    <>
      {tab === "updates" && <UpdatesTab />}
      {tab === "backups" && <BackupsTab />}
      {tab === "schedules" && <SchedulesTab />}
      {tab === "activity" && <ActivityTab />}
    </>
  )
}

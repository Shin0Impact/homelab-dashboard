import React, { useRef, useEffect } from "react"
import { useSelector } from "react-redux"
import { CategoriesSettings } from "./settings/CategoriesSettings"
import { AppearanceSettings } from "./settings/AppearanceSettings"
import { UserSettings } from "./settings/UserSettings"
import { BackupSettings } from "./settings/BackupSettings"
import { NotificationSettings } from "./settings/NotificationSettings"
import { InstallSettings } from "./settings/InstallSettings"
import { HomeNetworkSettings } from "./settings/HomeNetworkSettings"
import { GithubTokenSettings } from "./settings/GithubTokenSettings"
import { FeatureSettings } from "./settings/FeatureSettings"
import { OverviewSettings } from "./settings/OverviewSettings"
import { Maintenance, MAINTENANCE_TABS } from "./Maintenance"
import { authFetch, getToken } from "../lib/api"
import { Tabs } from "./Tabs"
import { TabPanels } from "./TabPanels"

const TABS = [{ key: "general", label: "General" }, { key: "overview", label: "Overview" }, ...MAINTENANCE_TABS]

export function Settings({ isAdmin = true, tab: requested = null, onTab }) {
  // Viewers only get General; the other tabs are admin tools.
  const tab = isAdmin && TABS.some((t) => t.key === requested) ? requested : "general"
  const { categories, refresh } = useSelector((state) => state.settings)
  const token = getToken()

  // The server copy is loaded once at app start (see App.jsx). Here we only push
  // changes made on this page; the first run is skipped so opening Settings on a
  // device with stale values can never overwrite what other devices already use.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (!token || !isAdmin) return
    localStorage.setItem("homelab_refresh", String(refresh))
    window.dispatchEvent(new Event("homelab_settings_updated"))
    authFetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categories, refresh }),
    }).catch((e) => console.error("Failed to sync settings to server", e))
  }, [categories, refresh, token, isAdmin])

  const renderTab = (k) => k === "general" ? (
    <div className="space-y-5">
      <div className="gap-5 lg:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid">
        <AppearanceSettings isAdmin={isAdmin} />
        <CategoriesSettings isAdmin={isAdmin} />
        <HomeNetworkSettings />
        <FeatureSettings isAdmin={isAdmin} />
        <InstallSettings />
        <GithubTokenSettings isAdmin={isAdmin} />
        <NotificationSettings isAdmin={isAdmin} />
      </div>
      <UserSettings token={token} isAdmin={isAdmin} />
      <BackupSettings isAdmin={isAdmin} />
    </div>
  ) : (
    <div className="space-y-5">
      {k === "overview" ? <OverviewSettings /> : <Maintenance tab={k} />}
    </div>
  )

  return (
    <div className="w-full space-y-5 p-4 sm:p-6 md:p-8">
      {isAdmin && <Tabs tabs={TABS} value={tab} onChange={onTab} />}
      <TabPanels keys={isAdmin ? TABS.map((t) => t.key) : ["general"]} value={tab} onChange={onTab} render={renderTab} />
    </div>
  )
}

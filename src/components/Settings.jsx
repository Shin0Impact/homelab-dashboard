import React, { useRef, useEffect } from "react"
import { useSelector } from "react-redux"
import { CategoriesSettings } from "./settings/CategoriesSettings"
import { AppearanceSettings } from "./settings/AppearanceSettings"
import { UserSettings } from "./settings/UserSettings"
import { BackupSettings } from "./settings/BackupSettings"
import { NotificationSettings } from "./settings/NotificationSettings"
import { InstallSettings } from "./settings/InstallSettings"
import { HomeNetworkSettings } from "./settings/HomeNetworkSettings"
import { OverviewSettings } from "./settings/OverviewSettings"
import { Maintenance, MAINTENANCE_TABS } from "./Maintenance"
import { authFetch, getToken } from "../lib/api"

function Group({ title, children }) {
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      {children}
    </div>
  )
}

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

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
      {isAdmin && (
        <div className="border-b border-border">
          <div className="flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => onTab?.(t.key)}
                className={`shrink-0 rounded-t-lg border-b-2 px-4 py-2 text-sm font-medium ${tab === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === "general" ? (
        <div className="mx-auto max-w-3xl space-y-8">
          <Group title="Look and feel">
            <AppearanceSettings isAdmin={isAdmin} />
            <CategoriesSettings isAdmin={isAdmin} />
          </Group>
          <Group title="This device">
            <HomeNetworkSettings />
            <InstallSettings />
            <NotificationSettings isAdmin={isAdmin} />
          </Group>
          <Group title="Accounts">
            <UserSettings token={token} isAdmin={isAdmin} />
          </Group>
          <Group title="Data">
            <BackupSettings isAdmin={isAdmin} />
          </Group>
        </div>
      ) : (
        <div className="space-y-5">
          {tab === "overview" ? <OverviewSettings /> : <Maintenance tab={tab} />}
        </div>
      )}
    </div>
  )
}

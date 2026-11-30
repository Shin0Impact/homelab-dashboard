import React, { useEffect } from "react"
import { useSelector, useDispatch } from "react-redux"
import { setSettings } from "../store/settingsSlice"
import { CategoriesSettings } from "./settings/CategoriesSettings"
import { AppearanceSettings } from "./settings/AppearanceSettings"
import { UserSettings } from "./settings/UserSettings"
import { BackupSettings } from "./settings/BackupSettings"
import { NotificationSettings } from "./settings/NotificationSettings"
import { HomeNetworkSettings } from "./settings/HomeNetworkSettings"
import { Maintenance, MAINTENANCE_TABS } from "./Maintenance"
import { authFetch, getToken } from "../lib/api"

const TABS = [{ key: "general", label: "General" }, ...MAINTENANCE_TABS]

export function Settings({ isAdmin = true, tab: requested = null, onTab }) {
  // Viewers only get General; the other tabs are admin tools.
  const tab = isAdmin && TABS.some((t) => t.key === requested) ? requested : "general"
  const dispatch = useDispatch()
  const { categories, theme, refresh } = useSelector((state) => state.settings)
  const token = getToken()

  useEffect(() => {
    async function loadBackendSettings() {
      if (!token) return
      try {
        const res = await authFetch("/api/settings")
        if (res.ok) {
          const data = await res.json()
          dispatch(setSettings(data))
        }
      } catch (err) {
        console.error("Failed to load server settings", err)
      }
    }
    loadBackendSettings()
  }, [dispatch, token])

  useEffect(() => {
    if (!token) return
    // These are shared, app-wide settings, so only an Admin can actually
    // persist them server-side — skip the request entirely for a Viewer
    // rather than firing a PUT that's just going to come back 403.
    if (!isAdmin) return

    // Sync refresh value to localStorage for components relying on window events
    localStorage.setItem("homelab_refresh", String(refresh))
    window.dispatchEvent(new Event("homelab_settings_updated"))

    authFetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categories, theme, refresh }),
    }).catch((e) => console.error("Failed to sync settings to server", e))
  }, [categories, theme, refresh, token, isAdmin])

  return (
    <div className="max-w-5xl space-y-6 p-4 sm:p-8">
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
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <CategoriesSettings isAdmin={isAdmin} />
          <AppearanceSettings />
          <HomeNetworkSettings />
          <UserSettings token={token} isAdmin={isAdmin} />
          <BackupSettings isAdmin={isAdmin} />
          <div className="lg:col-span-2"><NotificationSettings isAdmin={isAdmin} /></div>
        </div>
      ) : (
        <div className="space-y-5">
          <Maintenance tab={tab} />
        </div>
      )}
    </div>
  )
}

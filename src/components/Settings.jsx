import React, { useEffect } from "react"
import { useSelector, useDispatch } from "react-redux"
import { setSettings } from "../store/settingsSlice"
import { CategoriesSettings } from "./settings/CategoriesSettings"
import { AppearanceSettings } from "./settings/AppearanceSettings"
import { UserSettings } from "./settings/UserSettings"
import { BackupSettings } from "./settings/BackupSettings"
import { NotificationSettings } from "./settings/NotificationSettings"
import { Maintenance } from "./Maintenance"
import { authFetch, getToken } from "../lib/api"

export function Settings({ isAdmin = true, scrollTo = null, maintenanceTab = null }) {
  const dispatch = useDispatch()
  const { categories, theme, refresh } = useSelector((state) => state.settings)
  const token = getToken()

  // "Check for updates" and friends open Settings scrolled to the Maintenance section.
  useEffect(() => {
    if (!scrollTo) return
    const t = setTimeout(() => document.getElementById(scrollTo)?.scrollIntoView({ behavior: "smooth", block: "start" }), 150)
    return () => clearTimeout(t)
  }, [scrollTo, maintenanceTab])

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
    <div className="grid max-w-5xl grid-cols-1 gap-6 p-4 sm:p-8 lg:grid-cols-2">
      <CategoriesSettings isAdmin={isAdmin} />
      <AppearanceSettings />
      <UserSettings token={token} isAdmin={isAdmin} />
      <BackupSettings isAdmin={isAdmin} />
      <div className="lg:col-span-2"><NotificationSettings isAdmin={isAdmin} /></div>
      {isAdmin && (
        <section id="maintenance" className="scroll-mt-4 space-y-4 lg:col-span-2" aria-label="Maintenance">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Maintenance</h2>
            <p className="text-sm text-muted-foreground">Updates, backups, schedules and activity</p>
          </div>
          <Maintenance key={maintenanceTab || "default"} isAdmin={isAdmin} initialTab={maintenanceTab} embedded />
        </section>
      )}
    </div>
  )
}

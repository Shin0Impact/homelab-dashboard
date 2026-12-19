import React from "react"
import { useDispatch, useSelector } from "react-redux"
import { SlidersHorizontal } from "lucide-react"
import { Section } from "./Section"
import { authFetch } from "../../lib/api"
import { setSettings } from "../../store/settingsSlice"
import { useSystemInfo } from "../../lib/useSystemInfo"
import { RemountSettings } from "./RemountSettings"

const FEATURES = [
  { key: "hostfs", label: "System drive in Files", hint: "Lets admins browse the whole server from the Files page." },
  { key: "hostfsWrite", label: "Allow changes to the System drive", hint: "Lets admins edit, move and delete system files. Off means look only.", needs: "hostfs" },
  { key: "ssh", label: "SSH terminal", hint: "Lets admins open a shell on this server or other machines." },
  { key: "mountwatch", label: "Drive watch", hint: "Warns when a drive from fstab is not mounted or an app is writing to the system disk instead. Needs the System drive.", needs: "hostfs" },
  { key: "storagecheck", label: "Storage check result", hint: "Shows a warning on Home from your own storage check script (storage.json in /opt/appdata/homelab-alerts)." },
  { key: "ups", label: "UPS status", hint: "Shows the battery, load and power state of your UPS on Home. Reads from a NUT server on this machine (127.0.0.1:3493, UPS named ups)." },
  { key: "lan", label: "Local network scan", hint: "Lists the devices found on your home network." },
]

export function FeatureSettings({ isAdmin }) {
  const dispatch = useDispatch()
  const features = useSelector((s) => s.settings.features) || {}
  const { hostfsMount } = useSystemInfo(isAdmin)

  const toggle = async (key) => {
    const next = { ...features, [key]: features[key] !== true }
    dispatch(setSettings({ features: next }))
    try {
      await authFetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ features: next }),
      })
    } catch (e) {
      console.error("Failed to save features", e)
    }
  }

  return (
    <Section title="Features" icon={SlidersHorizontal} description={isAdmin ? "Off until you turn it on. What is off is hidden and blocked for everyone." : "Set by an admin."}>
      <ul className="space-y-3">
        {FEATURES.map((f) => {
          const on = features[f.key] === true
          const mount = hostfsMount
          const hint = f.key === "hostfsWrite" && mount === "ro" ? "The server drive is mounted read-only. Reinstall with HOSTFS_WRITE=1 to allow changes." : (f.key === "hostfs" || f.key === "hostfsWrite") && mount === null ? "The compose file does not share the server drive." : f.hint
          const blocked = (f.key === "hostfs" && mount === null) || (f.key === "hostfsWrite" && mount !== "rw")
          return (
            <li key={f.key} className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium">{f.label}</p>
                <p className="text-xs text-muted-foreground">{hint}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={f.label}
                disabled={!isAdmin || blocked || (f.needs && features[f.needs] !== true)}
                onClick={() => toggle(f.key)}
                className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors disabled:opacity-50 ${on ? "border-primary bg-primary" : "border-border bg-secondary"}`}
              >
                <span className="absolute top-0.5 rounded-full bg-background transition-all" style={{ height: 18, width: 18, left: on ? 22 : 2 }} />
              </button>
            </li>
          )
        })}
      </ul>
      {isAdmin && features.mountwatch === true && <RemountSettings />}
    </Section>
  )
}

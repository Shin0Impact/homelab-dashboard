import React from "react"
import { useDispatch, useSelector } from "react-redux"
import { SlidersHorizontal } from "lucide-react"
import { Section } from "./Section"
import { authFetch } from "../../lib/api"
import { setSettings } from "../../store/settingsSlice"

const FEATURES = [
  { key: "hostfs", label: "System drive in Files", hint: "Lets admins browse the whole server from the Files page." },
  { key: "hostfsWrite", label: "Allow changes to the System drive", hint: "Lets admins edit, move and delete system files. Off means look only.", needs: "hostfs" },
  { key: "ssh", label: "SSH terminal", hint: "Lets admins open a shell on this server or other machines." },
  { key: "lan", label: "Local network scan", hint: "Lists the devices found on your home network." },
]

export function FeatureSettings({ isAdmin }) {
  const dispatch = useDispatch()
  const features = useSelector((s) => s.settings.features) || {}

  const toggle = async (key) => {
    const next = { ...features, [key]: key === "hostfsWrite" ? features.hostfsWrite !== true : features[key] === false }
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
    <Section title="Features" icon={SlidersHorizontal} description={isAdmin ? "Turn off anything you do not use. It is hidden and blocked for everyone." : "Set by an admin."}>
      <ul className="space-y-3">
        {FEATURES.map((f) => {
          const on = f.key === "hostfsWrite" ? features.hostfsWrite === true : features[f.key] !== false
          return (
            <li key={f.key} className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium">{f.label}</p>
                <p className="text-xs text-muted-foreground">{f.hint}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={f.label}
                disabled={!isAdmin || (f.needs && features[f.needs] === false)}
                onClick={() => toggle(f.key)}
                className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors disabled:opacity-50 ${on ? "border-primary bg-primary" : "border-border bg-secondary"}`}
              >
                <span className="absolute top-0.5 rounded-full bg-background transition-all" style={{ height: 18, width: 18, left: on ? 22 : 2 }} />
              </button>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

import React from "react"
import { useSelector, useDispatch } from "react-redux"
import { setTheme, setAccent } from "../../store/settingsSlice"
import { Moon, Sun, Sparkles } from "lucide-react"
import { ACCENTS, DEFAULT_ACCENT } from "../../lib/accents"
import { saveAppearance } from "../../lib/sharedSettings"

const glass =
  "border border-border bg-card"


const THEME_OPTIONS = [
  { id: "default", label: "Default Dark", icon: Moon },
  { id: "amoled", label: "AMOLED Dark", icon: Sparkles },
  { id: "light", label: "Light Mode", icon: Sun },
]

export function AppearanceSettings({ isAdmin = false }) {
  const dispatch = useDispatch()
  const { theme = "default", accent = DEFAULT_ACCENT } = useSelector((state) => state.settings)

  return (
    <div className={`rounded-2xl p-6 ${glass}`}>
      <h2 className="text-base font-semibold">Appearance</h2>
      <p className="mt-1 text-sm text-muted-foreground">{isAdmin ? "Applies to every device the next time it loads or comes back to the screen." : "Only changes this device. An admin sets the look for everyone else."}</p>

      <div className="mt-5 space-y-5">
        {/* Theme Selection */}
        <div>
          <p className="text-sm font-medium">Theme Mode</p>
          <p className="mb-2.5 text-xs text-muted-foreground">Select active color scheme.</p>
          <div className="grid grid-cols-3 gap-2">
            {THEME_OPTIONS.map((t) => {
              const Icon = t.icon
              const isActive = theme === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => { dispatch(setTheme(t.id)); saveAppearance({ theme: t.id }, isAdmin) }}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-2.5 text-xs font-medium transition-all ${
                    isActive
                      ? "border-primary bg-primary/15 text-primary ring-1 ring-primary/25"
                      : "border-border bg-secondary/40 text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{t.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Accent */}
        <div>
          <p className="text-sm font-medium">Accent color</p>
          <p className="mb-2.5 text-xs text-muted-foreground">Used for buttons, links and the active page.</p>
          <div className="flex flex-wrap gap-2.5">
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => { dispatch(setAccent(a.id)); saveAppearance({ accent: a.id }, isAdmin) }}
                aria-label={a.label}
                aria-pressed={accent === a.id}
                title={a.label}
                className={`h-8 w-8 rounded-full border-2 transition-transform ${accent === a.id ? "scale-110 border-foreground" : "border-transparent"}`}
                style={{ backgroundColor: a.color }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
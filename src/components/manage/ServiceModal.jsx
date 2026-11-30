import React, { useState, useEffect } from "react"
import { X } from "lucide-react"
import { ICONS, glass } from "../UIHelpers"
import { Select } from "../Select"
import { DEFAULT_CATEGORIES } from "../../lib/categories"

const ICON_OPTIONS = [
  "container",
  "image",
  "cctv",
  "shield",
  "workflow",
  "bot",
  "music",
  "search",
  "download",
  "video",
]
function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

export function ServiceModal({ initial, onClose, onSave }) {
  const [name, setName] = useState(initial?.name ?? "")
  const [port, setPort] = useState(initial?.port ?? "")
  const [category, setCategory] = useState(initial?.category ?? "Infra")
  const [icon, setIcon] = useState(initial?.icon ?? "container")

  const [categories, setCategories] = useState(() => {
    const saved = localStorage.getItem("homelab_categories")
    return saved ? JSON.parse(saved) : DEFAULT_CATEGORIES
  })

  useEffect(() => {
    const handleCategoryUpdate = () => {
      const saved = localStorage.getItem("homelab_categories")
      if (saved) setCategories(JSON.parse(saved))
    }
    window.addEventListener("homelab_categories_updated", handleCategoryUpdate)
    return () => window.removeEventListener("homelab_categories_updated", handleCategoryUpdate)
  }, [])

  function handleSave() {
    if (!name.trim()) return

    const isFav = Boolean(initial?.is_favorite || initial?.favorite)

    onSave({
      id: initial?.id ?? `custom-${Date.now()}`,
      name: name.trim(),
      port: port ? Number(port) : null,
      category,
      icon,
      online: initial?.online ?? true,
      is_favorite: isFav,
      favorite: isFav,
      isCustom: true,
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-background/70 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative w-full max-w-md rounded-2xl p-5 sm:p-6 ${glass}`}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{initial ? "Edit Service" : "Add New Service"}</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <Field label="Service Name">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Portainer"
              className="w-full rounded-lg border border-border bg-input/40 px-3 py-2 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/20"
            />
          </Field>
          <Field label="Exposed Port">
            <input
              type="number"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              placeholder="e.g. 9000"
              className="w-full rounded-lg border border-border bg-input/40 px-3 py-2 font-mono text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/20"
            />
          </Field>
          <Field label="Category">
            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-border bg-input/40 px-3 py-2 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/20"
            >
              {categories.map((c) => (
                <option key={c} value={c} className="bg-popover">
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Fallback Icon">
            <div className="flex flex-wrap gap-2">
              {ICON_OPTIONS.map((key) => {
                const Icon = ICONS[key] || Container
                const selected = icon === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setIcon(key)}
                    className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors sm:h-10 sm:w-10 ${
                      selected
                        ? "border-primary/40 bg-primary/15 text-primary"
                        : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
                  </button>
                )
              })}
            </div>
          </Field>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            {initial ? "Save Changes" : "Add Service"}
          </button>
        </div>
      </div>
    </div>
  )
}

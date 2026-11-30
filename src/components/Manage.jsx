import React, { useState, useEffect } from "react"
import { Select } from "./Select"
import {
  Container,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
  Star,
  Square,
  Play,
  RotateCw,
  Loader2,
  ExternalLink,
  EyeOff,
  Eye,
} from "lucide-react"
import { ICONS, CategoryTag, ServiceIcon, StatusDot, glass } from "./UIHelpers"
import { authFetch } from "../lib/api"
import { getLaunchUrl } from "../lib/utils"
import { currentHost } from "../lib/homeNetwork"
import { useConfirm } from "./ConfirmDialog"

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
import { DEFAULT_CATEGORIES } from "../lib/categories"

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

function ServiceModal({ initial, onClose, onSave }) {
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

export function Manage({
  services: initialServices = [],
  categories = [],
  onAdd,
  onUpdate,
  onDelete,
  onRefresh,
  isAdmin = true,
}) {
  const [localServices, setLocalServices] = useState(initialServices)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("All")
  const [actionLoadingMap, setActionLoadingMap] = useState({})

  const [hiddenServices, setHiddenServices] = useState([])
  const [showHidden, setShowHidden] = useState(false)
  const [loadingHidden, setLoadingHidden] = useState(false)

  const askConfirm = useConfirm()

  useEffect(() => {
    setLocalServices(initialServices)
  }, [initialServices])

  const fetchHidden = async () => {
    if (!isAdmin) return
    setLoadingHidden(true)
    try {
      const res = await authFetch("/api/services/hidden")
      if (res.ok) {
        const data = await res.json()
        setHiddenServices(data.services || [])
      }
    } catch (err) {
      console.error("Failed to fetch hidden services:", err)
    } finally {
      setLoadingHidden(false)
    }
  }

  const handleToggleShowHidden = () => {
    const next = !showHidden
    setShowHidden(next)
    if (next) fetchHidden()
  }

  const handleUnhide = async (s) => {
    if (!isAdmin) return
    try {
      await authFetch(`/api/services/${s.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hidden: false }),
      })
      await fetchHidden()
      if (onRefresh) await onRefresh()
    } catch (err) {
      console.error("Failed to unhide service:", err)
    }
  }

  // Deleting a service backed by a real, still-running container can't
  // actually delete anything (the container just gets rediscovered on the
  // next poll) — so for those, this hides it from the dashboard instead,
  // and says so before doing it. Pure custom entries (added via "Add
  // Service", no container behind them) are genuinely removed.
  const handleDeleteClick = async (s) => {
    if (!isAdmin) return
    const isRealContainer = !s.isCustom

    const confirmed = await askConfirm({
      title: isRealContainer ? "Hide from dashboard?" : "Delete service?",
      message: isRealContainer
        ? `This won't stop or remove the actual container — Homelab OS didn't create it, so it isn't Homelab OS's to delete. "${s.name}" will just stop showing up here. You can bring it back later from "Hidden Services".`
        : `This removes "${s.name}" from the dashboard permanently.`,
      confirmLabel: isRealContainer ? "Hide" : "Delete",
      danger: !isRealContainer,
    })
    if (!confirmed) return

    if (onDelete) onDelete(s.id)
    if (isRealContainer && onRefresh) {
      // The container stays, so refresh to pull the now-hidden state.
      setTimeout(onRefresh, 300)
    }
  }

  const checkIsOnline = (s) => s.online || s.status === "online" || s.state === "running"
  const checkIsFavorite = (s) => Boolean(s.is_favorite || s.favorite)

  function openAdd() {
    if (!isAdmin) return
    setEditing(null)
    setModalOpen(true)
  }
  function openEdit(s) {
    if (!isAdmin) return
    setEditing(s)
    setModalOpen(true)
  }
  function handleSave(s) {
    if (editing && onUpdate) onUpdate(s)
    else if (onAdd) onAdd(s)
    setModalOpen(false)
  }

  function handleToggleFavorite(s) {
    if (!isAdmin) return
    const isFav = !checkIsFavorite(s)
    const updatedService = {
      ...s,
      is_favorite: isFav,
      favorite: isFav,
    }

    setLocalServices((prev) =>
      prev.map((item) => (item.id === s.id ? updatedService : item))
    )

    if (onUpdate) {
      onUpdate(updatedService)
    }
  }

  const handleContainerAction = async (service, action) => {
    if (!isAdmin) return
    setActionLoadingMap((prev) => ({ ...prev, [`${service.id}-${action}`]: true }))
    try {
      const res = await authFetch(`/api/containers/${service.id}/${action}`, {
        method: "POST",
      })
      if (res.ok && onRefresh) {
        await onRefresh()
      }
    } catch (err) {
      console.error(`Failed to ${action} container:`, err)
    } finally {
      setActionLoadingMap((prev) => ({ ...prev, [`${service.id}-${action}`]: false }))
    }
  }

  const filterOptions = [
    "All",
    ...new Set([...categories, ...localServices.map((s) => s.category).filter(Boolean)]),
  ]

  const filteredServices = localServices.filter((s) => {
    const q = searchTerm.toLowerCase()
    const matchesSearch =
      s.name?.toLowerCase().includes(q) ||
      s.category?.toLowerCase().includes(q) ||
      s.port?.toString().includes(q) ||
      s.url?.toLowerCase().includes(q)

    const matchesCat = selectedCategory === "All" || s.category === selectedCategory
    return matchesSearch && matchesCat
  })

  return (
    <div className="space-y-6 p-4 sm:p-6 md:p-8">
      {/* Integrated Single-Row Controls Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-bold tracking-tight text-foreground">Manage Services</h2>
          <span className="rounded-full bg-secondary/80 px-2.5 py-0.5 text-xs font-medium text-muted-foreground border border-border">
            {filteredServices.length} / {localServices.length}
          </span>
        </div>

        <div className="flex flex-1 items-center justify-end gap-3 sm:max-w-md">
          <div className="relative w-full">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search services..."
              className="w-full rounded-xl border border-border bg-input/40 pl-9 pr-4 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus:border-primary/40 focus:ring-2 focus:ring-primary/20"
            />
          </div>

          <button
            onClick={openAdd}
            disabled={!isAdmin}
            title={!isAdmin ? "Admin access required" : undefined}
            className="flex items-center gap-2 shrink-0 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Add New Service</span>
            <span className="sm:hidden">Add</span>
          </button>
          {isAdmin && (
            <button
              onClick={handleToggleShowHidden}
              className={`flex items-center gap-2 shrink-0 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                showHidden
                  ? "border-primary/30 bg-primary/15 text-primary"
                  : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"
              }`}
            >
              {showHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              <span className="hidden sm:inline">Hidden Services</span>
            </button>
          )}
        </div>
      </div>

      {/* Hidden Services Panel */}
      {isAdmin && showHidden && (
        <div className={`rounded-2xl p-4 ${glass}`}>
          <h3 className="text-sm font-semibold text-muted-foreground">
            Hidden Services {hiddenServices.length > 0 && `(${hiddenServices.length})`}
          </h3>
          {loadingHidden ? (
            <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading...
            </div>
          ) : hiddenServices.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Nothing hidden. Hidden containers stay running — they just won't show up in the list above.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {hiddenServices.map((s) => {
                const launchUrl = getLaunchUrl(s)
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/30 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary/70 ring-1 ring-white/5">
                        <ServiceIcon service={s} className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">{s.name}</span>
                          <StatusDot online={s.online} />
                          {!s.isCustom && s.category && <CategoryTag category={s.category} />}
                        </div>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          {[
                            s.containerName && s.containerName !== s.name ? s.containerName : null,
                            s.stack && s.stack !== "standalone" ? `stack: ${s.stack}` : null,
                            s.image,
                            launchUrl,
                          ]
                            .filter(Boolean)
                            .join("  ·  ") || "No additional details"}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => handleUnhide(s)}
                      className="flex shrink-0 items-center gap-1.5 rounded-lg bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/25"
                    >
                      <Eye className="h-3.5 w-3.5" /> Unhide
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Category Pills Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        {filterOptions.map((cat) => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              selectedCategory === cat
                ? "border-teal-500/40 bg-teal-500/20 text-teal-400"
                : "border-border bg-secondary/30 text-muted-foreground hover:text-foreground"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Desktop Table View */}
      <div className={`hidden overflow-hidden rounded-2xl md:block ${glass}`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-5 py-3 font-medium">Service</th>
              <th className="px-5 py-3 font-medium">Local URL / Port</th>
              <th className="px-5 py-3 font-medium">Category</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Control</th>
              <th className="px-5 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredServices.map((s) => {
              const isOnline = checkIsOnline(s)
              const isFav = checkIsFavorite(s)
              const computedUrl = s.port
                ? `${window.location.protocol}//${currentHost()}:${s.port}`
                : s.url || "No exposed port"

              const isStartLoading = !!actionLoadingMap[`${s.id}-start`]
              const isStopLoading = !!actionLoadingMap[`${s.id}-stop`]
              const isRestartLoading = !!actionLoadingMap[`${s.id}-restart`]

              return (
                <tr key={s.id} className="border-b border-border last:border-0 hover:bg-secondary/30">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary/70 ring-1 ring-white/5">
                        <ServiceIcon service={s} className="h-4 w-4" />
                      </span>
                      <span className="font-medium">{s.name}</span>
                    </div>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-muted-foreground">{computedUrl}</td>
                  <td className="px-5 py-3">
                    <CategoryTag category={s.category} />
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <StatusDot online={isOnline} />
                      <span className="text-xs text-muted-foreground">{isOnline ? "Running" : "Exited"}</span>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-1.5">
                      {isOnline ? (
                        <button
                          onClick={() => handleContainerAction(s, "stop")}
                          disabled={isStopLoading || !isAdmin}
                          title={!isAdmin ? "Admin access required" : "Stop Container"}
                          className="flex h-7 w-7 items-center justify-center rounded-md bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {isStopLoading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Square className="h-3.5 w-3.5 fill-current" />
                          )}
                        </button>
                      ) : (
                        <button
                          onClick={() => handleContainerAction(s, "start")}
                          disabled={isStartLoading || !isAdmin}
                          title={!isAdmin ? "Admin access required" : "Start Container"}
                          className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {isStartLoading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Play className="h-3.5 w-3.5 fill-current" />
                          )}
                        </button>
                      )}
                      <button
                        onClick={() => handleContainerAction(s, "restart")}
                        disabled={isRestartLoading || !isAdmin}
                        title={!isAdmin ? "Admin access required" : "Restart Container"}
                        className="flex h-7 w-7 items-center justify-center rounded-md bg-secondary/60 text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {isRestartLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCw className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      {(() => {
                        const launchUrl = getLaunchUrl(s)
                        return (
                          <a
                            href={launchUrl || undefined}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => !launchUrl && e.preventDefault()}
                            title={launchUrl ? "Launch" : "No reachable URL"}
                            className={`flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary/60 hover:text-foreground ${
                              !launchUrl ? "cursor-not-allowed opacity-40" : ""
                            }`}
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        )
                      })()}
                      <button
                        onClick={() => handleToggleFavorite(s)}
                        disabled={!isAdmin}
                        title={!isAdmin ? "Admin access required" : isFav ? "Remove from Favorites" : "Add to Favorites"}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                          isFav
                            ? "text-amber-400 hover:bg-amber-500/10"
                            : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                        }`}
                      >
                        <Star className={`h-4 w-4 ${isFav ? "fill-amber-400 text-amber-400" : ""}`} />
                      </button>
                      <button
                        onClick={() => openEdit(s)}
                        disabled={!isAdmin}
                        title={!isAdmin ? "Admin access required" : "Edit Service"}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary/60 hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteClick(s)}
                        disabled={!isAdmin}
                        title={!isAdmin ? "Admin access required" : s.isCustom ? "Delete Service" : "Hide from Dashboard"}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/15 hover:text-destructive disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {s.isCustom ? <Trash2 className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
            {filteredServices.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                  {localServices.length === 0
                    ? "No services registered or discovered."
                    : "No services match your search."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile View */}
      <div className="space-y-3 md:hidden">
        {filteredServices.map((s) => {
          const isOnline = checkIsOnline(s)
          const isFav = checkIsFavorite(s)
          const computedUrl = s.port
            ? `${window.location.protocol}//${currentHost()}:${s.port}`
            : s.url || "No exposed port"

          return (
            <div key={s.id} className={`rounded-xl p-4 ${glass}`}>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary/70 ring-1 ring-white/5">
                    <ServiceIcon service={s} className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-semibold text-sm">{s.name}</p>
                    <p className="font-mono text-xs text-muted-foreground truncate max-w-[180px] sm:max-w-xs">
                      {computedUrl}
                    </p>
                  </div>
                </div>
                <CategoryTag category={s.category} />
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                <div className="flex items-center gap-2">
                  <StatusDot online={isOnline} />
                  <span className="text-xs text-muted-foreground">{isOnline ? "Running" : "Exited"}</span>
                </div>

                <div className="flex items-center gap-1">
                  {isOnline ? (
                    <button
                      onClick={() => handleContainerAction(s, "stop")}
                      disabled={!isAdmin}
                      title={!isAdmin ? "Admin access required" : "Stop Container"}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-500/10 text-rose-400 disabled:opacity-40"
                    >
                      <Square className="h-4 w-4 fill-current" />
                    </button>
                  ) : (
                    <button
                      onClick={() => handleContainerAction(s, "start")}
                      disabled={!isAdmin}
                      title={!isAdmin ? "Admin access required" : "Start Container"}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 disabled:opacity-40"
                    >
                      <Play className="h-4 w-4 fill-current" />
                    </button>
                  )}
                  <button
                    onClick={() => handleContainerAction(s, "restart")}
                    disabled={!isAdmin}
                    title={!isAdmin ? "Admin access required" : "Restart Container"}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary/40 text-muted-foreground disabled:opacity-40"
                  >
                    <RotateCw className="h-4 w-4" />
                  </button>

                  <button
                    onClick={() => handleToggleFavorite(s)}
                    disabled={!isAdmin}
                    title={!isAdmin ? "Admin access required" : undefined}
                    className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors disabled:opacity-40 ${
                      isFav ? "text-amber-400 bg-amber-500/10" : "bg-secondary/40 text-muted-foreground"
                    }`}
                  >
                    <Star className={`h-4 w-4 ${isFav ? "fill-amber-400 text-amber-400" : ""}`} />
                  </button>
                  {(() => {
                    const launchUrl = getLaunchUrl(s)
                    return (
                      <a
                        href={launchUrl || undefined}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => !launchUrl && e.preventDefault()}
                        title={launchUrl ? "Launch" : "No reachable URL"}
                        className={`flex h-9 w-9 items-center justify-center rounded-lg bg-secondary/40 text-muted-foreground ${
                          !launchUrl ? "cursor-not-allowed opacity-40" : ""
                        }`}
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )
                  })()}
                  <button
                    onClick={() => openEdit(s)}
                    disabled={!isAdmin}
                    title={!isAdmin ? "Admin access required" : undefined}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary/40 text-muted-foreground disabled:opacity-40"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDeleteClick(s)}
                    disabled={!isAdmin}
                    title={!isAdmin ? "Admin access required" : s.isCustom ? "Delete Service" : "Hide from Dashboard"}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-destructive/10 text-destructive disabled:opacity-40"
                  >
                    {s.isCustom ? <Trash2 className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>
          )
        })}

        {filteredServices.length === 0 && (
          <div className={`py-8 text-center text-sm text-muted-foreground ${glass} rounded-xl`}>
            {localServices.length === 0
              ? "No services registered or discovered."
              : "No services match your search."}
          </div>
        )}
      </div>

      {modalOpen && <ServiceModal initial={editing} onClose={() => setModalOpen(false)} onSave={handleSave} />}
    </div>
  )
}
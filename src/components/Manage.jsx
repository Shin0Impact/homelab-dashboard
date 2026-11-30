import React, { useState, useEffect } from "react"
import { ServiceModal } from "./manage/ServiceModal"
import { HiddenPanel } from "./manage/HiddenPanel"
import { ServiceTable } from "./manage/ServiceTable"
import { ServiceCards } from "./manage/ServiceCards"
import { isFavorite } from "./manage/helpers"
import { Plus, Search, EyeOff, Eye } from "lucide-react"
import { authFetch } from "../lib/api"
import { useConfirm } from "./ConfirmDialog"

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
    const isFav = !isFavorite(s)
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

      {isAdmin && showHidden && <HiddenPanel services={hiddenServices} loading={loadingHidden} onUnhide={handleUnhide} />}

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

      <ServiceTable services={filteredServices} total={localServices.length} isAdmin={isAdmin} actionLoadingMap={actionLoadingMap} onAction={handleContainerAction} onToggleFavorite={handleToggleFavorite} onEdit={openEdit} onDelete={handleDeleteClick} />
      <ServiceCards services={filteredServices} total={localServices.length} isAdmin={isAdmin} onAction={handleContainerAction} onToggleFavorite={handleToggleFavorite} onEdit={openEdit} onDelete={handleDeleteClick} />

      {modalOpen && <ServiceModal initial={editing} onClose={() => setModalOpen(false)} onSave={handleSave} />}
    </div>
  )
}
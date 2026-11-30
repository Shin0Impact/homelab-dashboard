import React, { useState, useEffect } from "react"
import { ServiceModal } from "./manage/ServiceModal"
import { HiddenPanel } from "./manage/HiddenPanel"
import { ServiceTable } from "./manage/ServiceTable"
import { ServiceCards } from "./manage/ServiceCards"
import { isFavorite } from "./manage/helpers"
import { Plus, EyeOff, Eye } from "lucide-react"
import { authFetch } from "../lib/api"
import { useConfirm } from "./ConfirmDialog"
import { Chips } from "./Chips"
import { Toolbar, Count, SearchBox, toolBtn } from "./Toolbar"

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

  // A service backed by a running container cannot really be deleted (it is
  // rediscovered on the next poll), so it is hidden instead, after asking.
  // Custom entries with no container are removed for good.
  const handleDeleteClick = async (s) => {
    if (!isAdmin) return
    const isRealContainer = !s.isCustom

    const confirmed = await askConfirm({
      title: isRealContainer ? "Hide from dashboard?" : "Delete service?",
      message: isRealContainer
        ? `This won't stop or remove the actual container, Homelab OS didn't create it, so it isn't Homelab OS's to delete. "${s.name}" will just stop showing up here. You can bring it back later from "Hidden Services".`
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
    <div className="space-y-5 p-4 sm:p-6 md:p-8">
      <Toolbar title="Manage Services" left={<Count>{filteredServices.length} / {localServices.length}</Count>}>
        <SearchBox value={searchTerm} onChange={setSearchTerm} placeholder="Search services…" />
        <button onClick={openAdd} disabled={!isAdmin} title={!isAdmin ? "Admin access required" : undefined} className={toolBtn("primary")}>
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Add New Service</span>
          <span className="sm:hidden">Add</span>
        </button>
        {isAdmin && (
          <button onClick={handleToggleShowHidden} className={toolBtn(showHidden ? "active" : "ghost")}>
            {showHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            <span className="hidden sm:inline">Hidden Services</span>
          </button>
        )}
      </Toolbar>

      {isAdmin && showHidden && <HiddenPanel services={hiddenServices} loading={loadingHidden} onUnhide={handleUnhide} />}

      <Chips options={filterOptions} value={selectedCategory} onChange={setSelectedCategory} />

      <ServiceTable services={filteredServices} total={localServices.length} isAdmin={isAdmin} actionLoadingMap={actionLoadingMap} onAction={handleContainerAction} onToggleFavorite={handleToggleFavorite} onEdit={openEdit} onDelete={handleDeleteClick} />
      <ServiceCards services={filteredServices} total={localServices.length} isAdmin={isAdmin} onAction={handleContainerAction} onToggleFavorite={handleToggleFavorite} onEdit={openEdit} onDelete={handleDeleteClick} />

      {modalOpen && <ServiceModal initial={editing} onClose={() => setModalOpen(false)} onSave={handleSave} />}
    </div>
  )
}
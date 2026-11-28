import React, { useState } from "react"
import { useSelector, useDispatch } from "react-redux"
import { addCategory, removeCategory } from "../../store/settingsSlice"
import { Plus, X, Sparkles } from "lucide-react"
import { DEFAULT_CATEGORIES } from "../../lib/categories"

const glass =
  "border border-border bg-card"

export function CategoriesSettings({ isAdmin = true }) {
  const dispatch = useDispatch()
  const categories = useSelector((state) => state.settings.categories)
  const [newCat, setNewCat] = useState("")

  const handleAddCat = () => {
    if (!isAdmin) return
    const v = newCat.trim()
    if (v) {
      dispatch(addCategory(v))
      setNewCat("")
    }
  }

  const missing = DEFAULT_CATEGORIES.filter((c) => !categories.includes(c))
  const addSuggested = () => { if (isAdmin) missing.forEach((c) => dispatch(addCategory(c))) }

  return (
    <div className={`rounded-2xl p-6 ${glass}`}>
      <h2 className="text-base font-semibold">Categories</h2>
      <p className="mt-1 text-sm text-muted-foreground">Tags that group your services, stacks and store apps.</p>

      <div className="mt-4 flex flex-wrap gap-2">
        {categories.map((c) => (
          <span
            key={c}
            className="flex items-center gap-1.5 rounded-full border border-border bg-secondary/50 px-3 py-1 text-xs font-medium"
          >
            {c}
            <button
              onClick={() => isAdmin && dispatch(removeCategory(c))}
              disabled={!isAdmin}
              title={!isAdmin ? "Admin access required" : undefined}
              className="text-muted-foreground hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>

      {missing.length > 0 && isAdmin && (
        <button onClick={addSuggested} className="mt-3 flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20">
          <Sparkles className="h-3.5 w-3.5" /> Add suggested categories ({missing.length})
        </button>
      )}

      <div className="mt-4 flex gap-2">
        <input
          value={newCat}
          onChange={(e) => setNewCat(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) handleAddCat()
          }}
          placeholder={isAdmin ? "New category" : "Admin access required"}
          disabled={!isAdmin}
          className="flex-1 rounded-lg border border-border bg-input/40 px-3 py-2 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-40"
        />
        <button
          onClick={handleAddCat}
          disabled={!isAdmin}
          className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-4 w-4" />
          Add
        </button>
      </div>
    </div>
  )
}
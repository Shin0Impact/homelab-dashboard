import React, { useEffect, useMemo, useRef, useState } from "react"
import { Search, CornerDownLeft } from "lucide-react"
import { useNav } from "./Navigation"
import { getLaunchUrl } from "../lib/utils"
import { authFetch } from "../lib/api"
import { useToast } from "./Toast"

// Ctrl+K: jump to a page, open a service, or run a common action.
export function CommandPalette({ open, onClose, services, isAdmin, onNavigate }) {
  const toast = useToast()
  const nav = useNav()
  const [query, setQuery] = useState("")
  const [index, setIndex] = useState(0)
  const inputRef = useRef(null)

  useEffect(() => {
    if (open) { setQuery(""); setIndex(0); setTimeout(() => inputRef.current?.focus(), 0) }
  }, [open])

  const items = useMemo(() => {
    const list = []
    if (isAdmin) {
      list.push({ id: "a-stack", group: "Actions", label: "Create a new stack", run: () => onNavigate("stacks", "new") })
      list.push({ id: "a-install", group: "Actions", label: "Install an app", run: () => onNavigate("apps") })
      list.push({ id: "a-upd", group: "Actions", label: "Check for updates", run: () => onNavigate("maintenance") })
      list.push({ id: "a-bak", group: "Actions", label: "Back up now", run: () => onNavigate("maintenance", "backups") })
    }
    for (const n of nav) list.push({ id: `p-${n.key}`, group: "Go to", label: n.label, run: () => onNavigate(n.key) })
    for (const s of services.filter((x) => !x.isCustom || x.url)) {
      const url = getLaunchUrl(s)
      if (url) list.push({ id: `o-${s.id}`, group: "Services", label: `Open ${s.name}`, run: () => window.open(url, "_blank", "noreferrer") })
      if (isAdmin && !s.isCustom) {
        list.push({
          id: `r-${s.id}`, group: "Services", label: `Restart ${s.name}`,
          run: async () => {
            const res = await authFetch(`/api/containers/${encodeURIComponent(s.id)}/restart`, { method: "POST" })
            if (res.ok) toast.success(`${s.name} restarting`); else toast.error(`Could not restart ${s.name}`)
          },
        })
      }
    }
    return list
  }, [services, isAdmin, onNavigate, toast, nav])

  const results = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
    return items.filter((i) => terms.every((t) => i.label.toLowerCase().includes(t))).slice(0, 30)
  }, [items, query])

  useEffect(() => setIndex(0), [query])

  if (!open) return null
  const choose = (item) => { onClose(); item?.run() }
  const onKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)) }
    else if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)) }
    else if (e.key === "Enter") { e.preventDefault(); choose(results[index]) }
    else if (e.key === "Escape") onClose()
  }

  let lastGroup = ""
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center p-4 pt-[12vh]" role="dialog" aria-label="Search and commands">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-lg overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey}
            role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={results[index] ? `pal-${results[index].id}` : undefined}
            placeholder="Type a page, service or action" className="w-full bg-transparent outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ul id="palette-list" role="listbox" className="max-h-80 overflow-y-auto py-1">
          {results.map((r, i) => {
            const header = r.group !== lastGroup ? r.group : null
            lastGroup = r.group
            return (
              <React.Fragment key={r.id}>
                {header && <li role="presentation" className="px-4 pb-1 pt-2 text-xs text-muted-foreground">{header}</li>}
                <li id={`pal-${r.id}`} role="option" aria-selected={i === index} onMouseEnter={() => setIndex(i)} onClick={() => choose(r)}
                  className={`flex cursor-pointer items-center justify-between px-4 py-2 text-sm ${i === index ? "bg-secondary" : ""}`}>
                  {r.label}{i === index && <CornerDownLeft className="h-3.5 w-3.5 text-muted-foreground" />}
                </li>
              </React.Fragment>
            )
          })}
          {results.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Nothing matches "{query}".</li>}
        </ul>
      </div>
    </div>
  )
}

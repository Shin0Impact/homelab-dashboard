import React, { useMemo, useRef, useState } from "react"
import { ArrowDown, ArrowUp, Play, RefreshCw, RotateCw, Square, Terminal, X } from "lucide-react"
import { rate, glass } from "./constants"

export function ProcessTable({ processes, netByName, isAdmin, onAction, onRefresh }) {
  const [sortConfig, setSortConfig] = useState({ key: "cpu", direction: "desc" })
  const [activeMobileProc, setActiveMobileProc] = useState(null)
  const timerRef = useRef(null)

  const handleContainerAction = async (id, action) => {
    await onAction(id, action)
    setActiveMobileProc(null)
  }

  // Long press opens the action menu on touch screens. Only admins get it.
  const handleTouchStart = (proc) => {
    if (!isAdmin) return
    timerRef.current = setTimeout(() => {
      setActiveMobileProc(proc)
    }, 500)
  }

  const handleTouchEnd = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
  }

  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === "desc" ? "asc" : "desc",
    }))
  }

  const sortedProcesses = useMemo(() => {
    return [...processes].sort((a, b) => {
      let aVal = a[sortConfig.key]
      let bVal = b[sortConfig.key]

      if (sortConfig.key === "mem") {
        aVal = a.memValue
        bVal = b.memValue
      }

      if (aVal === bVal) {
        if (sortConfig.key !== "cpu") return b.cpu - a.cpu
        return b.memValue - a.memValue
      }

      if (aVal < bVal) return sortConfig.direction === "asc" ? -1 : 1
      if (aVal > bVal) return sortConfig.direction === "asc" ? 1 : -1
      return 0
    })
  }, [processes, sortConfig])

  const renderSortIndicator = (key) => {
    if (sortConfig.key !== key) return null
    return sortConfig.direction === "desc" ? (
      <ArrowDown className="inline h-3 w-3 ml-1 text-primary" />
    ) : (
      <ArrowUp className="inline h-3 w-3 ml-1 text-primary" />
    )
  }

  return (
    <>
    <div className="space-y-4 pt-2">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Task Manager</h2>
          <p className="text-xs text-muted-foreground">
            Active processes & resource load <span className="sm:hidden">(Press & hold for controls)</span>
          </p>
        </div>
        <button
          onClick={onRefresh}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary/40 text-muted-foreground hover:text-foreground"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      <div className={`overflow-hidden rounded-2xl ${glass}`}>
        <table className="w-full text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-border uppercase tracking-wide text-muted-foreground select-none">
              <th
                onClick={() => handleSort("name")}
                className="px-3 sm:px-5 py-3 font-medium cursor-pointer hover:text-foreground"
              >
                Process {renderSortIndicator("name")}
              </th>
              <th className="hidden sm:table-cell px-5 py-3 font-medium">Network</th>
              <th
                onClick={() => handleSort("cpu")}
                className="px-3 sm:px-5 py-3 font-medium cursor-pointer hover:text-foreground"
              >
                CPU {renderSortIndicator("cpu")}
              </th>
              <th
                onClick={() => handleSort("mem")}
                className="px-3 sm:px-5 py-3 font-medium cursor-pointer hover:text-foreground"
              >
                RAM {renderSortIndicator("mem")}
              </th>
              <th className="px-3 sm:px-5 py-3 font-medium">Status</th>
              <th className="hidden sm:table-cell px-5 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {sortedProcesses.map((p) => (
              <tr
                key={p.id}
                onTouchStart={() => handleTouchStart(p)}
                onTouchEnd={handleTouchEnd}
                onTouchMove={handleTouchEnd}
                className="border-b border-border last:border-0 hover:bg-secondary/30 select-none"
              >
                <td className="px-3 sm:px-5 py-3 font-medium">
                  <div className="flex items-center gap-2 max-w-[120px] sm:max-w-none truncate">
                    <Terminal className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{p.name}</span>
                  </div>
                </td>

                <td className="hidden sm:table-cell px-5 py-3 font-mono text-xs text-muted-foreground">
                  {netByName[p.name] ? `in ${rate(netByName[p.name].rxRate)} / out ${rate(netByName[p.name].txRate)}` : "-"}
                </td>

                <td className="px-3 sm:px-5 py-3 font-mono text-xs text-cyan-400 font-semibold">
                  {p.cpu ?? 0}%
                </td>

                <td className="px-3 sm:px-5 py-3 font-mono text-xs text-purple-400">
                  {p.mem ?? "0 MB"}
                </td>

                <td className="px-3 sm:px-5 py-3">
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] sm:text-[11px] font-medium ${
                      p.status === "running"
                        ? "bg-emerald-500/10 text-emerald-400"
                        : "bg-red-500/10 text-red-400"
                    }`}
                  >
                    {p.status}
                  </span>
                </td>

                {/* Desktop Actions */}
                <td className="hidden sm:table-cell px-5 py-3 text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    {p.status === "running" ? (
                      <button
                        onClick={() => handleContainerAction(p.id, "stop")}
                        disabled={!isAdmin}
                        title={!isAdmin ? "Admin access required" : undefined}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-400 hover:bg-rose-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Square className="h-3 w-3 fill-current" /> Stop
                      </button>
                    ) : (
                      <button
                        onClick={() => handleContainerAction(p.id, "start")}
                        disabled={!isAdmin}
                        title={!isAdmin ? "Admin access required" : undefined}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Play className="h-3 w-3 fill-current" /> Start
                      </button>
                    )}
                    <button
                      onClick={() => handleContainerAction(p.id, "restart")}
                      disabled={!isAdmin}
                      title={!isAdmin ? "Admin access required" : "Restart Container"}
                      className="inline-flex items-center gap-1 rounded-lg bg-secondary/60 px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <RotateCw className="h-3 w-3" /> Restart
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>

    {/* Mobile Long Press Action Menu Modal */}
    {activeMobileProc && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:hidden">
        <div
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={() => setActiveMobileProc(null)}
        />
        <div className={`relative w-full max-w-xs rounded-2xl p-5 ${glass} space-y-4`}>
          <div className="flex items-center justify-between border-b border-border pb-2">
            <h3 className="font-semibold text-sm">{activeMobileProc.name}</h3>
            <button
              onClick={() => setActiveMobileProc(null)}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {activeMobileProc.status === "running" ? (
              <button
                onClick={() => handleContainerAction(activeMobileProc.id, "stop")}
                className="flex items-center justify-center gap-2 rounded-xl bg-rose-500/15 py-2.5 text-xs font-medium text-rose-400"
              >
                <Square className="h-3.5 w-3.5 fill-current" /> Stop Process
              </button>
            ) : (
              <button
                onClick={() => handleContainerAction(activeMobileProc.id, "start")}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500/15 py-2.5 text-xs font-medium text-emerald-400"
              >
                <Play className="h-3.5 w-3.5 fill-current" /> Start Process
              </button>
            )}
            <button
              onClick={() => handleContainerAction(activeMobileProc.id, "restart")}
              className="flex items-center justify-center gap-2 rounded-xl bg-secondary py-2.5 text-xs font-medium text-foreground"
            >
              <RotateCw className="h-3.5 w-3.5" /> Restart Process
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  )
}

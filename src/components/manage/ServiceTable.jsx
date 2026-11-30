import React from "react"
import { Pencil, Trash2, Star, Square, Play, RotateCw, Loader2, ExternalLink, EyeOff } from "lucide-react"
import { CategoryTag, ServiceIcon, StatusDot, glass } from "../UIHelpers"
import { getLaunchUrl } from "../../lib/utils"
import { currentHost } from "../../lib/homeNetwork"
import { appUrl } from "../../lib/homeNetworkCore"

import { isOnline, isFavorite } from "./helpers"

export function ServiceTable({ services, total, isAdmin, actionLoadingMap, onAction, onToggleFavorite, onEdit, onDelete }) {
  return (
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
          {services.map((s) => {
            const online = isOnline(s)
            const isFav = isFavorite(s)
            const computedUrl = s.port
              ? appUrl(currentHost(), s.port)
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
                    <StatusDot online={online} />
                    <span className="text-xs text-muted-foreground">{online ? "Running" : "Exited"}</span>
                  </div>
                </td>
                <td className="px-5 py-3">
                  <div className="flex items-center gap-1.5">
                    {online ? (
                      <button
                        onClick={() => onAction(s, "stop")}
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
                        onClick={() => onAction(s, "start")}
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
                      onClick={() => onAction(s, "restart")}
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
                      onClick={() => onToggleFavorite(s)}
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
                      onClick={() => onEdit(s)}
                      disabled={!isAdmin}
                      title={!isAdmin ? "Admin access required" : "Edit Service"}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary/60 hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => onDelete(s)}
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
          {services.length === 0 && (
            <tr>
              <td colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                {total === 0
                  ? "No services registered or discovered."
                  : "No services match your search."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

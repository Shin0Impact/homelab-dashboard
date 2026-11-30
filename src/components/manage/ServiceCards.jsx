import React from "react"
import { Pencil, Trash2, Star, Square, Play, RotateCw, ExternalLink, EyeOff } from "lucide-react"
import { CategoryTag, ServiceIcon, StatusDot, glass } from "../UIHelpers"
import { getLaunchUrl } from "../../lib/utils"
import { currentHost } from "../../lib/homeNetwork"
import { appUrl } from "../../lib/homeNetworkCore"

import { isOnline, isFavorite } from "./helpers"

export function ServiceCards({ services, total, isAdmin, onAction, onToggleFavorite, onEdit, onDelete }) {
  return (
    <div className="space-y-3 md:hidden">
      {services.map((s) => {
        const online = isOnline(s)
        const isFav = isFavorite(s)
        const computedUrl = s.port
          ? appUrl(currentHost(), s.port)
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
                <StatusDot online={online} />
                <span className="text-xs text-muted-foreground">{online ? "Running" : "Exited"}</span>
              </div>

              <div className="flex items-center gap-1">
                {online ? (
                  <button
                    onClick={() => onAction(s, "stop")}
                    disabled={!isAdmin}
                    title={!isAdmin ? "Admin access required" : "Stop Container"}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-500/10 text-rose-400 disabled:opacity-40"
                  >
                    <Square className="h-4 w-4 fill-current" />
                  </button>
                ) : (
                  <button
                    onClick={() => onAction(s, "start")}
                    disabled={!isAdmin}
                    title={!isAdmin ? "Admin access required" : "Start Container"}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 disabled:opacity-40"
                  >
                    <Play className="h-4 w-4 fill-current" />
                  </button>
                )}
                <button
                  onClick={() => onAction(s, "restart")}
                  disabled={!isAdmin}
                  title={!isAdmin ? "Admin access required" : "Restart Container"}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary/40 text-muted-foreground disabled:opacity-40"
                >
                  <RotateCw className="h-4 w-4" />
                </button>

                <button
                  onClick={() => onToggleFavorite(s)}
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
                  onClick={() => onEdit(s)}
                  disabled={!isAdmin}
                  title={!isAdmin ? "Admin access required" : undefined}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary/40 text-muted-foreground disabled:opacity-40"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  onClick={() => onDelete(s)}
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

      {services.length === 0 && (
        <div className={`py-8 text-center text-sm text-muted-foreground ${glass} rounded-xl`}>
          {total === 0
            ? "No services registered or discovered."
            : "No services match your search."}
        </div>
      )}
    </div>
  )
}

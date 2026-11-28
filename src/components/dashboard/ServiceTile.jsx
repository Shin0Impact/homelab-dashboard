import React from "react"
import { Play, Square, Loader2 } from "lucide-react"
import { ServiceIcon, StatusDot } from "../UIHelpers"
import { getLaunchUrl } from "../../lib/utils"

// One service. The whole tile opens the app; start/stop sits on top of it.
export function ServiceTile({ service, isOnline, isLoading, onToggle, isAdmin }) {
  const url = getLaunchUrl(service)
  const sub = service.port ? `port ${service.port}` : service.image?.split("/").pop() || ""

  return (
    <div className="group relative flex items-center gap-3 border border-border bg-card px-3 py-2.5 transition-colors hover:bg-secondary/60">
      {url && (
        <a href={url} target="_blank" rel="noreferrer" className="absolute inset-0" aria-label={`Open ${service.name}`} />
      )}
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-secondary">
        <ServiceIcon service={service} className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium leading-tight">{service.name}</p>
        <p className="truncate text-xs text-muted-foreground">{url ? sub : "no web port"}</p>
      </div>
      <StatusDot online={isOnline} />
      {isAdmin && (
        <button
          onClick={() => onToggle(service)}
          disabled={isLoading}
          aria-label={isOnline ? `Stop ${service.name}` : `Start ${service.name}`}
          title={isOnline ? "Stop" : "Start"}
          className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-50 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
        >
          {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : isOnline ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
        </button>
      )}
    </div>
  )
}

import React from "react"
import { Play, Square, Loader2, ExternalLink, Copy, RotateCw, ScrollText, SquareTerminal, Box } from "lucide-react"
import { useContextMenu, copyText } from "../ContextMenu"
import { ServiceIcon, StatusDot } from "../UIHelpers"
import { getLaunchUrl } from "../../lib/utils"

function useTile({ service, isOnline, onToggle, onAction, isAdmin }) {
  const url = getLaunchUrl(service)
  const real = isAdmin && onAction && !service.isCustom // custom links are not containers
  const ctx = useContextMenu(() => [
    { header: service.name },
    url && { label: "Open in new tab", icon: ExternalLink, onClick: () => window.open(url, "_blank", "noopener") },
    url && { label: "Copy address", icon: Copy, onClick: () => copyText(url) },
    isAdmin && !service.isCustom && { divider: true },
    isAdmin && !service.isCustom && { label: isOnline ? "Stop" : "Start", icon: isOnline ? Square : Play, danger: isOnline, onClick: () => onToggle(service) },
    real && isOnline && { label: "Restart", icon: RotateCw, onClick: () => onAction(service, "restart") },
    real && { divider: true },
    real && { label: "Live logs", icon: ScrollText, onClick: () => onAction(service, "logs") },
    real && isOnline && { label: "Terminal", icon: SquareTerminal, onClick: () => onAction(service, "shell") },
    real && { label: "Show in Containers", icon: Box, onClick: () => onAction(service, "containers") },
    real && service.image && { label: "Copy image", icon: Copy, onClick: () => copyText(service.image) },
  ])
  const sub = service.port ? `port ${service.port}` : service.image?.split("/").pop() || ""
  return { url, ctx, sub }
}

function Toggle({ service, isOnline, isLoading, onToggle, className = "" }) {
  return (
    <button
      onClick={() => onToggle(service)}
      disabled={isLoading}
      aria-label={isOnline ? `Stop ${service.name}` : `Start ${service.name}`}
      title={isOnline ? "Stop" : "Start"}
      className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-50 ${className}`}
    >
      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : isOnline ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
    </button>
  )
}

function Restart({ service, isOnline, isLoading, onAction, isAdmin, className = "" }) {
  if (!isAdmin || !onAction || service.isCustom || !isOnline) return null
  return (
    <button
      onClick={() => onAction(service, "restart")}
      disabled={isLoading}
      aria-label={`Restart ${service.name}`}
      title="Restart"
      className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-50 ${className}`}
    >
      <RotateCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
    </button>
  )
}

const Cover = ({ url, name, className = "" }) => url && <a href={url} target="_blank" rel="noreferrer" className={`absolute inset-0 ${className}`} aria-label={`Open ${name}`} />

// The whole tile opens the app. Start/stop sits on top of it on larger screens;
// on a phone it is in the long-press menu so the tiles stay uncluttered.
export function ServiceTile(props) {
  const { service, isOnline, isLoading, onToggle, onAction, isAdmin, attention, variant = "cards" } = props
  const { url, ctx, sub } = useTile(props)

  if (variant === "grid") {
    // The outline is around the logo only; the name sits below it. A red dot means the app
    // has something recent in Activity. Start/stop and the rest are in the right-click / long-press menu.
    return (
      <div {...ctx} title={attention || undefined} className={`group relative flex flex-col items-center gap-2 ${isOnline || service.isCustom ? "" : "opacity-50"}`}>
        <Cover url={url} name={service.name} className="z-10" />
        <span className="relative block aspect-square w-full overflow-hidden rounded-2xl border border-border bg-card transition-colors group-hover:border-primary/50 group-hover:bg-secondary/50">
          <ServiceIcon service={service} className="absolute inset-[14%] h-[72%] w-[72%]" />
          {attention && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-destructive shadow-[0_0_6px_var(--color-destructive)]" aria-label="Recent activity" />}
        </span>
        <p className="w-full truncate text-center text-sm font-medium leading-tight">{service.name}</p>
      </div>
    )
  }

  if (variant === "list") {
    return (
      <div {...ctx} className="group relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 hover:bg-secondary/50 md:grid-cols-[minmax(0,2fr)_6rem_5rem_minmax(0,2fr)_4.5rem] md:px-4">
        <Cover url={url} name={service.name} />
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary"><ServiceIcon service={service} className="h-5 w-5" /></span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium leading-tight">{service.name}</p>
            <p className="truncate text-xs text-muted-foreground md:hidden">{[sub, service.category].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <span className="flex items-center gap-2 text-xs text-muted-foreground md:order-none">
          {service.isCustom ? <span className="hidden md:inline">Link</span> : <><StatusDot online={isOnline} /><span className="hidden md:inline">{isOnline ? "Running" : "Stopped"}</span></>}
        </span>
        <span className="num hidden text-xs text-muted-foreground md:block">{service.port || "-"}</span>
        <span className="hidden min-w-0 truncate text-xs text-muted-foreground md:block" title={service.image}>{service.image || "-"}</span>
        <span className="hidden justify-end gap-0.5 md:flex">
          <Restart {...{ service, isOnline, isLoading, onAction, isAdmin }} className="md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" />
          {isAdmin && !service.isCustom && <Toggle {...{ service, isOnline, isLoading, onToggle }} className="md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" />}
        </span>
      </div>
    )
  }

  return (
    <div {...ctx} className="group relative flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-3 transition-colors hover:border-primary/50 hover:bg-secondary/50 md:gap-3.5 md:px-4 md:py-3.5">
      <Cover url={url} name={service.name} />
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary md:h-11 md:w-11">
        <ServiceIcon service={service} className="h-6 w-6" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium leading-tight">{service.name}</p>
        <p className="truncate text-xs text-muted-foreground">{url ? sub : "no web port"}</p>
      </div>
      {!service.isCustom && <StatusDot online={isOnline} />}
      <Restart {...{ service, isOnline, isLoading, onAction, isAdmin }} className="hidden md:flex md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" />
      {isAdmin && !service.isCustom && <Toggle {...{ service, isOnline, isLoading, onToggle }} className="hidden md:flex md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" />}
    </div>
  )
}

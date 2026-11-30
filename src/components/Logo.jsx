import React from "react"

// The Homelab OS mark: a server rack under a roof. The roof and the lights use
// the current accent colour and the rack is the text colour, so it follows both
// the accent and the light/dark theme.
export function LogoMark({ className = "h-6 w-6" }) {
  return (
    <svg viewBox="8 6 84 88" className={className} aria-hidden="true">
      <path d="M14 36 L50 12 L86 36" fill="none" stroke="var(--color-primary)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      {[42, 59, 76].map((y) => (
        <g key={y}>
          <rect x="16" y={y} width="68" height="14" rx="4" fill="var(--color-foreground)" opacity="0.9" />
          <circle cx="26" cy={y + 7} r="3.4" fill="var(--color-primary)" />
        </g>
      ))}
    </svg>
  )
}

// A rounded tile holding the mark, for the sign-in and setup screens.
export function LogoTile({ className = "h-14 w-14" }) {
  return (
    <div className={`flex items-center justify-center rounded-2xl bg-primary/15 ring-1 ring-primary/25 ${className}`}>
      <LogoMark className="h-8 w-8" />
    </div>
  )
}

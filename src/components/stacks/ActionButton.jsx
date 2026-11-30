import React from "react"


export function ActionButton({ icon: Icon, label, onClick, disabled, tone = "secondary" }) {
  const tones = {
    secondary: "border-border bg-secondary text-secondary-foreground hover:bg-secondary/80",
    green: "border-emerald-500/20 bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25",
    red: "border-rose-500/20 bg-rose-500/15 text-rose-500 hover:bg-rose-500/25",
  }
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${tones[tone]}`}
    >
      <Icon className="h-3.5 w-3.5" /> <span className="hidden lg:inline">{label}</span>
    </button>
  )
}

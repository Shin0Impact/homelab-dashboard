import React from "react"

// A page that fails to draw used to leave the whole screen black until a reload.
// Two causes are handled here: a page chunk from an older build that no longer exists
// after an update (reload once to get the new build), and any other error (show it).
const CHUNK = /dynamically imported module|Importing a module script failed|Loading chunk|error loading dynamically/i

// Reloads at most once every 30 seconds, so a real failure cannot loop.
export function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem("homelab.reloaded") || 0)
    if (Date.now() - last < 30000) return false
    sessionStorage.setItem("homelab.reloaded", String(Date.now()))
  } catch {
    return false
  }
  window.location.reload()
  return true
}

export class ErrorBoundary extends React.Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    console.error(error)
    if (CHUNK.test(String(error?.message))) reloadOnce()
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className={`${this.props.full ? "min-h-svh " : ""}flex items-center justify-center bg-background p-6 text-foreground`}>
        <div className="w-full max-w-md space-y-3 rounded-xl border border-border bg-card p-5">
          <p className="font-semibold">This page could not be drawn</p>
          <p className="break-words font-mono text-xs text-muted-foreground">{String(error?.message || error)}</p>
          <div className="flex gap-2">
            <button onClick={() => window.location.reload()} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Reload</button>
            <button onClick={() => this.setState({ error: null })} className="rounded-lg border border-border px-4 py-2 text-sm">Try again</button>
          </div>
        </div>
      </div>
    )
  }
}

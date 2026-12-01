import { usePreview } from "./preview"
import { useEffect, useRef, useSyncExternalStore } from "react"

// What the current page hands to the shell: a count shown beside the title in the
// top bar, and the actions the floating + offers on this page.
let state = { count: null, actions: [] }
const subs = new Set()
const set = (patch) => { state = { ...state, ...patch }; subs.forEach((f) => f()) }
const subscribe = (f) => { subs.add(f); return () => subs.delete(f) }

// Ask the next page to run one of its actions as soon as it registers it, so the
// floating + can open "New stack" or the upload picker in one tap from anywhere.
let pending = null
export function runOnPage(label) { pending = { label: label.toLowerCase(), at: Date.now() } }
function runPending() {
  if (!pending) return
  if (Date.now() - pending.at > 4000) { pending = null; return }
  const hit = state.actions.find((a) => a.label.toLowerCase() === pending.label)
  if (!hit) return
  pending = null
  setTimeout(hit.go, 60)
}

export const usePageChrome = () => useSyncExternalStore(subscribe, () => state)

export function usePageCount(n) {
  const preview = usePreview()
  useEffect(() => {
    if (preview) return
    set({ count: n ?? null })
    return () => set({ count: null })
  }, [n, preview])
}

// actions: [{ label, icon, onClick }]. Re-registered when the labels change.
export function usePageActions(actions) {
  const preview = usePreview()
  const ref = useRef(actions)
  ref.current = actions
  const key = actions.map((a) => a.label).join("|")
  useEffect(() => {
    if (preview) return
    set({ actions: ref.current.map((a, i) => ({ label: a.label, icon: a.icon, go: () => ref.current[i]?.onClick?.() })) })
    runPending()
    return () => set({ actions: [] })
  }, [key, preview])
}

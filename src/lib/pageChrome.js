import { useEffect, useRef, useSyncExternalStore } from "react"

// What the current page hands to the shell: a count shown beside the title in the
// top bar, and the actions the floating + offers on this page.
let state = { count: null, actions: [] }
const subs = new Set()
const set = (patch) => { state = { ...state, ...patch }; subs.forEach((f) => f()) }
const subscribe = (f) => { subs.add(f); return () => subs.delete(f) }

export const usePageChrome = () => useSyncExternalStore(subscribe, () => state)

export function usePageCount(n) {
  useEffect(() => {
    set({ count: n ?? null })
    return () => set({ count: null })
  }, [n])
}

// actions: [{ label, icon, onClick }]. Re-registered when the labels change.
export function usePageActions(actions) {
  const ref = useRef(actions)
  ref.current = actions
  const key = actions.map((a) => a.label).join("|")
  useEffect(() => {
    set({ actions: ref.current.map((a, i) => ({ label: a.label, icon: a.icon, go: () => ref.current[i]?.onClick?.() })) })
    return () => set({ actions: [] })
  }, [key])
}

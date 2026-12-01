// Pages with a tab bar register it here so a sideways swipe moves between tabs first.
let tabs = null

export function registerSwipeTabs(t) {
  tabs = t
  return () => { if (tabs === t) tabs = null }
}

// dir: +1 for the next tab, -1 for the previous. True when a tab took the swipe.
export function swipeTabs(dir) {
  if (!tabs) return false
  const i = tabs.keys.indexOf(tabs.value)
  const next = tabs.keys[i + dir]
  if (i < 0 || next === undefined) return false
  tabs.set(next)
  return true
}

// The registered tab bar, if it can be previewed while dragging.
export function peekableTabs(dir) {
  if (!tabs || !tabs.peek) return null
  const i = tabs.keys.indexOf(tabs.value)
  return i >= 0 && tabs.keys[i + dir] !== undefined ? tabs.keys[i + dir] : null
}

// True when a tab bar could take a swipe in this direction.
export function canSwipeTabs(dir) {
  if (!tabs) return false
  const i = tabs.keys.indexOf(tabs.value)
  return i >= 0 && tabs.keys[i + dir] !== undefined
}

import { Copy, Scissors, ClipboardPaste, TextSelect, ExternalLink, Trash2, Pencil, Play, Square, RotateCw, ScrollText, Download, Plus, Eye, EyeOff, Star, Save, KeyRound, ArrowDownToLine, SquareTerminal, RefreshCw } from "lucide-react"
import { copyText } from "./clipboard"

// What the right-click menu offers for the thing under the pointer:
// text fields, list rows and cards, and the panels around them.
export const FIELD = "textarea, input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button]):not([type=submit]):not([type=range]):not([type=color])"

function setFieldValue(el, v) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v)
  el.dispatchEvent(new Event("input", { bubbles: true }))
}

export function fieldItems(el) {
  const range = () => { try { return [el.selectionStart ?? 0, el.selectionEnd ?? 0] } catch { return [0, 0] } }
  const [s, e] = range()
  const has = e > s
  const secret = el.type === "password"
  const locked = el.readOnly || el.disabled
  const canPaste = Boolean(navigator.clipboard?.readText && window.isSecureContext)
  const put = (text) => {
    el.focus()
    setFieldValue(el, el.value.slice(0, s) + text + el.value.slice(e))
    try { el.setSelectionRange(s + text.length, s + text.length) } catch { /* ignore */ }
  }
  return [
    { label: "Cut", icon: Scissors, disabled: !has || secret || locked, onClick: async () => { await copyText(el.value.slice(s, e)); put("") } },
    { label: "Copy", icon: Copy, disabled: !has || secret, onClick: () => copyText(el.value.slice(s, e)) },
    { label: "Paste", icon: ClipboardPaste, disabled: !canPaste || locked, hint: canPaste ? "" : "needs https", onClick: async () => { try { put(await navigator.clipboard.readText()) } catch { /* denied */ } } },
    { divider: true },
    { label: "Select all", icon: TextSelect, disabled: !el.value, onClick: () => { el.focus(); el.select() } },
  ]
}

// The list row or card around the clicked point: a table row, list item, or an element
// that looks like one of several identical siblings.
export function rowAround(target) {
  let el = target
  for (let i = 0; i < 8 && el && el !== document.body; i++, el = el.parentElement) {
    if (el.matches?.("tr") && el.closest("thead")) return null
    if (el.matches?.("tr, li, [data-row]")) return el
    const r = el.getBoundingClientRect()
    if (r.height > 260) break
    const kin = el.parentElement ? [...el.parentElement.children].filter((c) => c.tagName === el.tagName && c.className === el.className) : []
    if (kin.length >= 2 && el.querySelector("button, a[href]")) return el
  }
  return null
}

// A panel, card or form around the point (anything that isn't the whole page).
export function panelAround(target) {
  const el = target.closest?.("section, article, form, [role=dialog], [aria-label]:not(button):not(input):not(a):not(svg), .rounded-xl, .rounded-2xl")
  if (!el) return null
  const r = el.getBoundingClientRect()
  return r.height > 700 || r.width > window.innerWidth * 0.98 && r.height > 500 ? null : el
}

// Picks an icon for a generated action from its name.
const ICONS = [
  [/delete|remove|trash|revoke/i, Trash2], [/edit|rename|password/i, Pencil], [/restart|reload|retry/i, RotateCw],
  [/stop|pause|disable|down\b/i, Square], [/start|run|resume|enable/i, Play], [/log/i, ScrollText], [/terminal|shell|console/i, SquareTerminal],
  [/update|upgrade|pull/i, ArrowDownToLine], [/download|export|backup/i, Download], [/add|new|create|install/i, Plus],
  [/hide/i, EyeOff], [/show|view|open|preview/i, Eye], [/favou?rite|pin|star/i, Star], [/save|apply/i, Save], [/key|token/i, KeyRound],
  [/check|scan|refresh|sync/i, RefreshCw], [/copy/i, Copy], [/link|visit/i, ExternalLink],
]
const iconFor = (label) => ICONS.find(([re]) => re.test(label))?.[1]

const labelOf = (el) => {
  const named = el.getAttribute("aria-label") || el.getAttribute("data-tip") || el.getAttribute("title")
  if (named) return named.replace(/\s+/g, " ").trim()
  const first = (el.innerText || el.textContent || "").split("\n").map((x) => x.trim()).find(Boolean) || ""
  return first
}

// What you can do to this row: its own buttons and links, listed in the menu.
// True when the control sits inside one of several identical siblings (a tile or card in a grid).
// A section's menu must not list every tile's own buttons.
function inRepeated(c, within) {
  for (let el = c; el && el !== within; el = el.parentElement) {
    const par = el.parentElement
    if (par && el !== c && [...par.children].filter((k) => k.tagName === el.tagName && k.className === el.className).length >= 2) return true
  }
  return false
}

export function rowItems(row, fallbackTitle = "") {
  const heading = row.querySelector("h1, h2, h3, h4")?.textContent?.trim()
  const firstLine = row.innerText.split("\n").map((x) => x.trim()).find(Boolean) || ""
  // A panel with no heading would otherwise be titled by its first line (often a table's column names).
  const guess = fallbackTitle && (firstLine.includes("\t") || firstLine.length > 50) ? fallbackTitle : firstLine
  const title = (row.getAttribute("data-label") || row.getAttribute("aria-label") || heading || guess || "").slice(0, 60)
  const seen = new Set()
  const actions = []
  for (const c of row.querySelectorAll("button, a[href]")) {
    if (c.closest("[role=menu]")) continue
    const inner = c.closest("tr, li, [data-row]")
    if (inner && inner !== row && row.contains(inner)) continue // that row's own actions
    if (!row.matches("tr, li, [data-row]") && inRepeated(c, row)) continue // a tile's own actions
    const label = labelOf(c).slice(0, 40)
    if (!label || seen.has(label.toLowerCase())) continue
    seen.add(label.toLowerCase())
    actions.push({ icon: iconFor(label), label, disabled: c.disabled || c.getAttribute("aria-disabled") === "true", danger: /delete|remove|stop|trash|revoke/i.test(label), onClick: () => c.click() })
    if (actions.length >= 10) break
  }
  const items = []
  if (title) items.push({ header: title })
  items.push(...actions)
  if (title) {
    if (actions.length) items.push({ divider: true })
    items.push({ label: "Copy name", icon: Copy, onClick: () => copyText(title) })
  }
  return items
}

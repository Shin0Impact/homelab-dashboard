import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Copy, Scissors, ClipboardPaste, TextSelect, ExternalLink, Link as LinkIcon, Home, Search, RefreshCw, Trash2, Pencil, Play, Square, RotateCw, ScrollText, Download, Plus, Eye, EyeOff, Star, Save, KeyRound, ArrowDownToLine, SquareTerminal } from "lucide-react"

// Everything the browser would show natively is replaced here: the right-click /
// long-press menu and the hover / tap tooltips. Pages add their own menus with
// useContextMenu() or openMenu(); anywhere else gets a sensible default menu.

let current = null
const subs = new Set()
const publish = (v) => { current = v; subs.forEach((f) => f(v)) }
const closeMenu = () => publish(null)

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true }
  } catch { /* fall through */ }
  const ta = document.createElement("textarea")
  ta.value = text
  ta.setAttribute("readonly", "")
  ta.style.cssText = "position:fixed;opacity:0;top:0;left:0"
  document.body.appendChild(ta)
  ta.select()
  let ok = false
  try { ok = document.execCommand("copy") } catch { /* ignore */ }
  ta.remove()
  return ok
}

// items: [{ label, icon, onClick, danger, disabled, hint }, { divider: true }]
export function openMenu(e, items) {
  const list = (items || []).filter(Boolean)
  if (!list.length) return
  e.preventDefault()
  publish({ x: e.clientX, y: e.clientY, items: list })
}

export function useContextMenu(build) {
  return { onContextMenu: (e) => openMenu(e, typeof build === "function" ? build() : build) }
}

const FIELD = "textarea, input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button]):not([type=submit]):not([type=range]):not([type=color])"

function setFieldValue(el, v) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v)
  el.dispatchEvent(new Event("input", { bubbles: true }))
}

function fieldItems(el) {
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
function rowAround(target) {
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
function panelAround(target) {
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

function rowItems(row, fallbackTitle = "") {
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

function Menu({ menu }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ x: menu.x, y: menu.y })
  const [active, setActive] = useState(-1)

  useLayoutEffect(() => {
    const r = ref.current.getBoundingClientRect()
    setPos({
      x: Math.max(8, Math.min(menu.x + 2, window.innerWidth - r.width - 8)),
      y: Math.max(8, Math.min(menu.y + 2, window.innerHeight - r.height - 8)),
    })
  }, [menu])

  const run = (it) => {
    if (it.disabled) return
    closeMenu()
    setTimeout(() => it.onClick?.(), 0)
  }

  useEffect(() => {
    const ok = menu.items.map((it, i) => (it.divider || it.header || it.disabled ? -1 : i)).filter((i) => i >= 0)
    const down = (e) => { if (!ref.current?.contains(e.target)) closeMenu() }
    const key = (e) => {
      if (e.key === "Escape") { e.preventDefault(); closeMenu() }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault()
        const at = ok.indexOf(active)
        const next = e.key === "ArrowDown" ? ok[(at + 1) % ok.length] : ok[(at <= 0 ? ok.length : at) - 1]
        setActive(next)
      } else if (e.key === "Enter" && active >= 0) { e.preventDefault(); run(menu.items[active]) }
      else if (e.key === "Tab") closeMenu()
    }
    window.addEventListener("pointerdown", down, true)
    window.addEventListener("keydown", key, true)
    window.addEventListener("scroll", closeMenu, true)
    window.addEventListener("resize", closeMenu)
    window.addEventListener("blur", closeMenu)
    return () => {
      window.removeEventListener("pointerdown", down, true)
      window.removeEventListener("keydown", key, true)
      window.removeEventListener("scroll", closeMenu, true)
      window.removeEventListener("resize", closeMenu)
      window.removeEventListener("blur", closeMenu)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu, active])

  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={{ left: pos.x, top: pos.y }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[300] min-w-[200px] max-w-[300px] animate-[toast-in_0.12s_ease-out] select-none rounded-xl border border-border bg-popover/95 p-1.5 text-sm shadow-2xl backdrop-blur-2xl"
    >
      {menu.items.map((it, i) =>
        it.header ? (
          <div key={i} className="truncate px-3 pb-1.5 pt-1 text-xs font-medium text-muted-foreground">{it.header}</div>
        ) : it.divider ? (
          <div key={i} className="my-1 h-px bg-border" role="separator" />
        ) : (
          <button
            key={i}
            role="menuitem"
            disabled={it.disabled}
            onClick={() => run(it)}
            onMouseEnter={() => !it.disabled && setActive(i)}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left disabled:opacity-40 ${
              active === i ? (it.danger ? "bg-destructive/15" : "bg-secondary") : ""
            } ${it.danger ? "text-destructive" : ""}`}
          >
            {it.icon && <it.icon className="h-4 w-4 shrink-0" />}
            <span className="flex-1 truncate">{it.label}</span>
            {it.hint && <span className="text-xs text-muted-foreground">{it.hint}</span>}
          </button>
        ),
      )}
    </div>,
    document.body,
  )
}

function TipBubble({ tip }) {
  const ref = useRef(null)
  const [pos, setPos] = useState(null)
  useLayoutEffect(() => {
    const r = ref.current.getBoundingClientRect()
    const left = Math.max(8, Math.min(tip.x - r.width / 2, window.innerWidth - r.width - 8))
    const above = tip.top - r.height - 8
    setPos({ left, top: above >= 8 ? above : tip.bottom + 8 })
  }, [tip])
  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" }}
      className="pointer-events-none fixed z-[310] max-w-xs rounded-lg border border-border bg-popover/95 px-2.5 py-1.5 text-xs shadow-xl backdrop-blur-xl"
    >
      {tip.text}
    </div>,
    document.body,
  )
}

export function ContextMenuLayer({ onHome, onSearch, page, atHome }) {
  const [menu, setMenu] = useState(current)
  const [tip, setTip] = useState(null)
  const actions = useRef({})
  actions.current = { onHome, onSearch, page, atHome }

  useEffect(() => {
    subs.add(setMenu)
    return () => { subs.delete(setMenu) }
  }, [])

  // Right click, and long press on touch screens.
  useEffect(() => {
    let seenAt = 0
    let press = null
    const navItems = () => [
      !actions.current.atHome && { label: "Home", icon: Home, onClick: () => actions.current.onHome?.() },
      { label: "Search", icon: Search, hint: "Ctrl K", onClick: () => actions.current.onSearch?.() },
      { label: "Refresh page", icon: RefreshCw, onClick: () => window.location.reload() },
    ].filter(Boolean)
    const onCtx = (e) => {
      seenAt = Date.now()
      if (e.defaultPrevented) return // a page already opened its own menu
      const t = e.target
      if (t.closest?.(".xterm, [data-native-menu]")) return
      e.preventDefault()
      const field = t.closest?.(FIELD)
      let items
      if (field) {
        field.focus()
        items = fieldItems(field)
      } else if (rowAround(t) && !t.closest?.("a[href]")) {
        items = rowItems(rowAround(t))
      } else if (!t.closest?.("a[href]") && (panelAround(t) || t.closest?.("button"))) {
        const panel = panelAround(t)
        const ctl = t.closest?.("button")
        items = panel ? rowItems(panel, actions.current.page || "") : [{ header: actions.current.page || "" }]
        const name = ctl && !ctl.closest("[role=menu]") ? labelOf(ctl).slice(0, 40) : ""
        if (name && items[0]?.header === name) items.shift() // the header would just repeat the button
        if (name && !items.some((i) => i.label === name)) {
          const at = items.findIndex((i) => !i.header)
          items.splice(at < 0 ? items.length : at, 0, { icon: iconFor(name), label: name, disabled: ctl.disabled, danger: /delete|remove|stop|trash|revoke/i.test(name), onClick: () => ctl.click() })
        }
        items.push({ divider: true }, ...navItems())
      } else {
        const a = t.closest?.("a[href]")
        const sel = window.getSelection?.().toString().trim()
        items = []
        if (a) items.push({ label: "Open link in new tab", icon: ExternalLink, onClick: () => window.open(a.href, "_blank", "noopener") }, { label: "Copy link address", icon: LinkIcon, onClick: () => copyText(a.href) })
        if (sel) items.push({ label: "Copy", icon: Copy, onClick: () => copyText(sel) })
        if (items.length) items.push({ divider: true })
        if (!items.length && actions.current.page) items.push({ header: actions.current.page })
        items.push(...navItems())
      }
      publish({ x: e.clientX, y: e.clientY, items })
    }
    const clear = () => { if (press) { clearTimeout(press.timer); press = null } }
    const start = (e) => {
      clear()
      if (e.touches.length !== 1 || e.target.closest?.(".xterm")) return
      const { clientX: x, clientY: y } = e.touches[0]
      const target = e.target
      const began = Date.now()
      press = {
        x, y,
        timer: setTimeout(() => {
          press = null
          if (seenAt > began) return // the browser already sent its own contextmenu event
          target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window }))
          // the lifted finger must not also click whatever is underneath
          const swallow = (ev) => { ev.preventDefault(); ev.stopPropagation() }
          window.addEventListener("click", swallow, { capture: true, once: true })
          setTimeout(() => window.removeEventListener("click", swallow, true), 700)
        }, 550),
      }
    }
    const move = (e) => {
      if (!press) return
      const t = e.touches[0]
      if (Math.hypot(t.clientX - press.x, t.clientY - press.y) > 10) clear()
    }
    document.addEventListener("contextmenu", onCtx)
    document.addEventListener("touchstart", start, { passive: true })
    document.addEventListener("touchmove", move, { passive: true })
    document.addEventListener("touchend", clear)
    document.addEventListener("touchcancel", clear)
    return () => {
      document.removeEventListener("contextmenu", onCtx)
      document.removeEventListener("touchstart", start)
      document.removeEventListener("touchmove", move)
      document.removeEventListener("touchend", clear)
      document.removeEventListener("touchcancel", clear)
      clear()
    }
  }, [])

  // Tooltips: any element with a title attribute gets a themed one instead of the browser's.
  // On touch screens, tapping a non-button element shows it for a moment.
  useEffect(() => {
    let timer
    let hideTimer
    const hide = () => { clearTimeout(timer); clearTimeout(hideTimer); setTip(null) }
    const find = (t) => {
      const el = t?.closest?.("[title],[data-tip]")
      return el && el.tagName !== "IFRAME" ? el : null
    }
    const grab = (el) => {
      const t = el.getAttribute("title")
      if (t) {
        if (!el.hasAttribute("aria-label") && !el.textContent.trim()) el.setAttribute("aria-label", t)
        el.setAttribute("data-tip", t)
        el.removeAttribute("title")
      }
      return el.getAttribute("data-tip")
    }
    const show = (el, text) => {
      const r = el.getBoundingClientRect()
      setTip({ text, x: r.left + r.width / 2, top: r.top, bottom: r.bottom })
    }
    const over = (e) => {
      if (e.pointerType === "touch") return
      const el = find(e.target)
      if (!el) return
      const text = grab(el)
      if (!text) return
      clearTimeout(timer)
      timer = setTimeout(() => show(el, text), 300)
    }
    const out = (e) => { const el = find(e.target); if (el && !el.contains(e.relatedTarget)) hide() }
    const down = (e) => {
      hide()
      if (e.pointerType !== "touch") return
      const el = find(e.target)
      if (el) grab(el)
    }
    const up = (e) => {
      if (e.pointerType !== "touch") return
      const el = find(e.target)
      if (!el || el.closest("a,button,input,select,textarea,label,[role=button]")) return
      const text = grab(el)
      if (text) { show(el, text); hideTimer = setTimeout(hide, 2500) }
    }
    const focus = (e) => {
      if (!e.target.matches?.(":focus-visible")) return
      const el = find(e.target)
      const text = el && grab(el)
      if (text) show(el, text)
    }
    document.addEventListener("pointerover", over)
    document.addEventListener("pointerout", out)
    document.addEventListener("pointerdown", down, true)
    document.addEventListener("pointerup", up)
    document.addEventListener("focusin", focus)
    document.addEventListener("focusout", hide)
    window.addEventListener("scroll", hide, true)
    window.addEventListener("keydown", hide, true)
    return () => {
      hide()
      document.removeEventListener("pointerover", over)
      document.removeEventListener("pointerout", out)
      document.removeEventListener("pointerdown", down, true)
      document.removeEventListener("pointerup", up)
      document.removeEventListener("focusin", focus)
      document.removeEventListener("focusout", hide)
      window.removeEventListener("scroll", hide, true)
      window.removeEventListener("keydown", hide, true)
    }
  }, [])

  return (
    <>
      {menu && <Menu menu={menu} />}
      {tip && <TipBubble tip={tip} />}
    </>
  )
}

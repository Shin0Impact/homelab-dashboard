import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Check, ChevronDown } from "lucide-react"

const textOf = (n) => React.Children.toArray(n).map((c) => (typeof c === "object" ? textOf(c.props?.children) : String(c))).join("")

// Drop-in replacement for <select> so the dropdown matches the app instead of
// the browser's. Same props: value, onChange(e) with e.target.value, <option> children.
export function Select({ value, onChange, children, className = "", disabled, name, ...rest }) {
  const options = React.Children.toArray(children)
    .filter((c) => c?.type === "option")
    .map((c) => ({ value: String(c.props.value ?? textOf(c.props.children)), label: textOf(c.props.children), disabled: c.props.disabled }))
  const current = options.find((o) => o.value === String(value ?? ""))
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(-1)
  const btn = useRef(null)
  const list = useRef(null)
  const [box, setBox] = useState(null)

  const pick = (o) => {
    if (o.disabled) return
    setOpen(false)
    onChange?.({ target: { value: o.value, name } })
    btn.current?.focus()
  }

  useLayoutEffect(() => {
    if (!open) return
    const r = btn.current.getBoundingClientRect()
    const h = Math.min(260, options.length * 40 + 12)
    const below = window.innerHeight - r.bottom - 8
    const up = below < h && r.top > below
    setBox({ left: r.left, width: Math.max(r.width, 160), top: up ? r.top - h - 4 : r.bottom + 4, maxHeight: Math.min(260, up ? r.top - 12 : below) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open) return
    const down = (e) => { if (!list.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false) }
    const key = (e) => {
      const on = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0)
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false) }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault()
        const at = on.indexOf(hi)
        setHi(e.key === "ArrowDown" ? on[(at + 1) % on.length] : on[(at <= 0 ? on.length : at) - 1])
      } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (hi >= 0) pick(options[hi]) }
      else if (e.key === "Tab") setOpen(false)
    }
    window.addEventListener("pointerdown", down, true)
    window.addEventListener("keydown", key, true)
    window.addEventListener("resize", () => setOpen(false))
    return () => {
      window.removeEventListener("pointerdown", down, true)
      window.removeEventListener("keydown", key, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hi, options.length])

  const classes = className.replace(/\b(inline-block|inline-flex|block|flex)\b/g, "")
  return (
    <>
      <button
        ref={btn}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => { setHi(options.findIndex((o) => o.value === String(value ?? ""))); setOpen((o) => !o) }}
        className={`${classes} flex items-center justify-between gap-2 text-left disabled:opacity-50`}
        {...rest}
      >
        <span className="truncate">{current?.label ?? ""}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
      {open && createPortal(
        <ul
          ref={list}
          role="listbox"
          style={box ? { left: box.left, top: box.top, width: box.width, maxHeight: box.maxHeight } : { visibility: "hidden" }}
          className="fixed z-[300] animate-[toast-in_0.12s_ease-out] overflow-y-auto rounded-xl border border-border bg-popover/95 p-1.5 text-sm shadow-2xl backdrop-blur-2xl"
        >
          {options.map((o, i) => (
            <li key={`${o.value}-${i}`} role="option" aria-selected={o.value === String(value ?? "")}>
              <button
                type="button"
                disabled={o.disabled}
                onClick={() => pick(o)}
                onMouseEnter={() => setHi(i)}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left disabled:opacity-40 ${hi === i ? "bg-secondary" : ""}`}
              >
                <span className="flex-1 truncate">{o.label}</span>
                {o.value === String(value ?? "") && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </button>
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </>
  )
}

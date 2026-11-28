import React, { useEffect } from "react"
import { Select } from "./Select"

const pad = (n) => String(n).padStart(2, "0")
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const box = "rounded-lg border border-border bg-input/40 px-3 py-2 text-sm"

// "HH:MM" picker built from the app's own dropdowns (replaces the browser's time input).
export function TimeField({ value, onChange, className = box }) {
  const [h = "09", m = "00"] = String(value || "09:00").split(":")
  return (
    <span className="inline-flex items-center gap-1.5">
      <Select value={h} onChange={(e) => onChange(`${e.target.value}:${m}`)} className={`${className} w-[4.5rem]`} aria-label="Hour">
        {range(0, 23).map((n) => <option key={n} value={pad(n)}>{pad(n)}</option>)}
      </Select>
      <span className="text-muted-foreground">:</span>
      <Select value={m} onChange={(e) => onChange(`${h}:${e.target.value}`)} className={`${className} w-[4.5rem]`} aria-label="Minute">
        {range(0, 59).map((n) => <option key={n} value={pad(n)}>{pad(n)}</option>)}
      </Select>
    </span>
  )
}

// "YYYY-MM-DDTHH:MM" picker (replaces datetime-local).
export function DateTimeField({ value, onChange, className = box }) {
  const now = new Date()
  // An empty field starts one hour from now, so what you see is what gets saved.
  useEffect(() => {
    if (value) return
    const n = new Date(Date.now() + 3600_000)
    onChange(`${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}T${pad(n.getHours())}:${pad(n.getMinutes())}`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [d = "", t = "09:00"] = String(value || "").split("T")
  const [y, mo, da] = d ? d.split("-").map(Number) : [now.getFullYear(), now.getMonth() + 1, now.getDate()]
  const emit = (Y, M, D, time) => {
    const last = new Date(Y, M, 0).getDate()
    onChange(`${Y}-${pad(M)}-${pad(Math.min(D, last))}T${time}`)
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Select value={String(da)} onChange={(e) => emit(y, mo, Number(e.target.value), t)} className={`${className} w-[4.5rem]`} aria-label="Day">
        {range(1, 31).map((n) => <option key={n} value={String(n)}>{n}</option>)}
      </Select>
      <Select value={String(mo)} onChange={(e) => emit(y, Number(e.target.value), da, t)} className={`${className} w-24`} aria-label="Month">
        {MONTHS.map((n, i) => <option key={n} value={String(i + 1)}>{n}</option>)}
      </Select>
      <Select value={String(y)} onChange={(e) => emit(Number(e.target.value), mo, da, t)} className={`${className} w-24`} aria-label="Year">
        {range(now.getFullYear(), now.getFullYear() + 5).map((n) => <option key={n} value={String(n)}>{n}</option>)}
      </Select>
      <TimeField value={t} onChange={(v) => emit(y, mo, da, v)} className={className} />
    </span>
  )
}

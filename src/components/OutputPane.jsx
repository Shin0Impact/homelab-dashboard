import React, { useEffect, useRef } from "react"
import { Loader2 } from "lucide-react"

// Scrolling terminal-style output for streamed command results.
export function OutputPane({ text, running, className = "max-h-56" }) {
  const ref = useRef(null)
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [text])
  if (!text && !running) return null
  return (
    <pre ref={ref} className={`${className} overflow-auto whitespace-pre-wrap break-all rounded-xl border border-border bg-black/70 p-3 font-mono text-[11px] leading-relaxed text-emerald-400`}>
      {text || "Starting…"}
      {running && <Loader2 className="ml-1 inline h-3 w-3 animate-spin" />}
    </pre>
  )
}

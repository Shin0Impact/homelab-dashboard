import React, { useEffect, useRef, useState } from "react"
import { X, ChevronLeft, ChevronRight, Download, Loader2 } from "lucide-react"
import { authFetch } from "../lib/api"

// Opens one file inline. `items` is the list of previewable files in the
// folder so the arrow keys can step through photos or tracks.
export function FilePreview({ root, items, index, join, onIndex, onClose, onDownload }) {
  const file = items[index]
  const [state, setState] = useState({ loading: true })
  const [text, setText] = useState("")
  const joinRef = useRef(join)
  joinRef.current = join

  useEffect(() => {
    let live = true
    setState({ loading: true })
    setText("")
    ;(async () => {
      try {
        const res = await authFetch("/api/files/media-ticket", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ root, path: joinRef.current(file.name) }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.message || "Cannot preview this file")
        const url = `/api/files/media?ticket=${data.ticket}`
        if (data.kind === "text") setText(await (await fetch(url)).text())
        if (live) setState({ kind: data.kind, url })
      } catch (err) {
        if (live) setState({ error: err.message })
      }
    })()
    return () => { live = false }
  }, [root, file.name])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose()
      if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1)
      if (e.key === "ArrowRight" && index < items.length - 1) onIndex(index + 1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [index, items.length, onClose, onIndex])

  const { kind, url, error, loading } = state
  const brokenVideo = () => setState({ error: "Your browser can't play this format. Download it to open in a player like VLC." })

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90" role="dialog" aria-label={`Preview of ${file.name}`}>
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-white">
        <span className="min-w-0 truncate font-medium">{file.name}</span>
        <div className="flex shrink-0 items-center gap-1">
          <button onClick={() => onDownload(file)} className="rounded-lg p-2 hover:bg-white/10" title="Download" aria-label="Download"><Download className="h-5 w-5" /></button>
          <button onClick={onClose} className="rounded-lg p-2 hover:bg-white/10" title="Close" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {index > 0 && (
          <button onClick={() => onIndex(index - 1)} aria-label="Previous" className="absolute left-2 z-10 rounded-full bg-black/60 p-2 text-white hover:bg-black/80"><ChevronLeft className="h-6 w-6" /></button>
        )}
        {index < items.length - 1 && (
          <button onClick={() => onIndex(index + 1)} aria-label="Next" className="absolute right-2 z-10 rounded-full bg-black/60 p-2 text-white hover:bg-black/80"><ChevronRight className="h-6 w-6" /></button>
        )}

        {loading && <Loader2 className="h-8 w-8 animate-spin text-white/70" />}
        {error && (
          <div className="max-w-sm space-y-3 text-center text-white">
            <p>{error}</p>
            <button onClick={() => onDownload(file)} className="rounded-lg bg-white/15 px-4 py-2 text-sm hover:bg-white/25">Download</button>
          </div>
        )}
        {kind === "image" && <img src={url} alt={file.name} className="max-h-full max-w-full object-contain" />}
        {kind === "video" && <video key={url} src={url} controls autoPlay onError={brokenVideo} className="max-h-full max-w-full" />}
        {kind === "audio" && <audio key={url} src={url} controls autoPlay onError={brokenVideo} className="w-full max-w-xl" />}
        {kind === "pdf" && <iframe src={url} title={file.name} className="h-full w-full max-w-4xl rounded-lg bg-white" />}
        {kind === "text" && <pre className="h-full w-full max-w-4xl overflow-auto rounded-lg bg-card p-4 text-sm text-foreground">{text}</pre>}
      </div>
    </div>
  )
}

import React, { useState, useEffect, useCallback, useRef } from "react"
import { Folder, File as FileIcon, Upload, FolderPlus, Download, Pencil, Trash2, ChevronRight, Loader2, HardDrive } from "lucide-react"
import { authFetch } from "../lib/api"
import { glass } from "./UIHelpers"
import { useToast } from "./Toast"
import { useConfirm } from "./ConfirmDialog"
import { FilePreview } from "./FilePreview"

const PREVIEW_EXT = /\.(jpe?g|png|gif|webp|avif|bmp|mp4|m4v|webm|mkv|mov|ogv|mp3|flac|wav|ogg|opus|m4a|aac|pdf|txt|md|log|json|ya?ml|toml|ini|conf|env|csv|xml|sh|js|ts|py|css|html|srt|nfo)$/i
const canPreview = (e) => !e.dir && PREVIEW_EXT.test(e.name)

function fmtSize(n) {
  if (n == null) return ""
  if (n < 1024) return `${n} B`
  const u = ["KB", "MB", "GB", "TB"]
  let i = -1
  do { n /= 1024; i++ } while (n >= 1024 && i < u.length - 1)
  return `${n.toFixed(n >= 100 ? 0 : 1)} ${u[i]}`
}

const json = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })

export function Files({ isAdmin = false }) {
  const toast = useToast()
  const askConfirm = useConfirm()
  const fileInput = useRef(null)

  const [roots, setRoots] = useState([])
  const [root, setRoot] = useState(0)
  const [cwd, setCwd] = useState("/")
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(null)
  const [previewName, setPreviewName] = useState(null)

  useEffect(() => {
    if (!isAdmin) return
    authFetch("/api/files/roots").then((r) => r.json()).then((d) => Array.isArray(d) && setRoots(d)).catch(() => {})
  }, [isAdmin])

  const load = useCallback(async () => {
    if (!isAdmin || roots.length === 0) return
    setLoading(true)
    try {
      const res = await authFetch(`/api/files/list?root=${root}&path=${encodeURIComponent(cwd)}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.message)
      setEntries(data.entries)
    } catch (err) {
      toast.error(err.message || "Cannot list folder")
      setCwd("/")
    } finally {
      setLoading(false)
    }
  }, [isAdmin, roots.length, root, cwd, toast])

  useEffect(() => { load() }, [load])

  if (!isAdmin) {
    return <p className="p-8 text-sm text-muted-foreground">The file manager requires an Admin account.</p>
  }

  const join = (name) => (cwd === "/" ? `/${name}` : `${cwd}/${name}`)
  const previewable = entries.filter(canPreview)
  const previewIndex = previewable.findIndex((e) => e.name === previewName)
  const crumbs = cwd.split("/").filter(Boolean)

  const fail = async (res, fallback) => {
    const j = await res.json().catch(() => ({}))
    toast.error(j.message || fallback)
  }

  const mkdir = async () => {
    const name = window.prompt("New folder name")
    if (!name) return
    const res = await authFetch("/api/files/mkdir", json({ root, path: cwd, name }))
    if (!res.ok) return fail(res, "Could not create folder")
    load()
  }

  const rename = async (e) => {
    const newName = window.prompt("Rename to", e.name)
    if (!newName || newName === e.name) return
    const res = await authFetch("/api/files/rename", json({ root, path: join(e.name), newName }))
    if (!res.ok) return fail(res, "Rename failed")
    load()
  }

  const remove = async (e) => {
    const ok = await askConfirm({
      title: `Delete "${e.name}"?`,
      message: "It is moved to the .trash folder at the top of this drive, not erased.",
      confirmLabel: "Move to trash",
      danger: true,
    })
    if (!ok) return
    const res = await authFetch("/api/files/delete", json({ root, path: join(e.name) }))
    if (!res.ok) return fail(res, "Delete failed")
    load()
  }

  const download = async (e) => {
    const res = await authFetch("/api/files/download-ticket", json({ root, path: join(e.name) }))
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return toast.error(data.message || "Download failed")
    const a = document.createElement("a")
    a.href = `/api/files/download?ticket=${data.ticket}`
    a.download = e.name
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const upload = async (files) => {
    for (const f of files) {
      setUploading(f.name)
      const url = `/api/files/upload?root=${root}&path=${encodeURIComponent(cwd)}&name=${encodeURIComponent(f.name)}`
      const res = await authFetch(url, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: f })
      if (!res.ok) await fail(res, `Upload of ${f.name} failed`)
    }
    setUploading(null)
    load()
  }

  return (
    <div className="space-y-5 p-4 sm:p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {roots.map((r) => (
            <button
              key={r.index}
              onClick={() => { setRoot(r.index); setCwd("/") }}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${root === r.index ? "border-primary/30 bg-primary/15 text-primary" : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"}`}
            >
              <HardDrive className="h-3.5 w-3.5" /> {r.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={mkdir} className="flex items-center gap-1.5 rounded-xl border border-border bg-secondary/40 px-3 py-1.5 text-xs font-semibold hover:bg-secondary/70">
            <FolderPlus className="h-4 w-4" /> New folder
          </button>
          <button onClick={() => fileInput.current?.click()} disabled={!!uploading} className="flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {uploading ? "Uploading…" : "Upload"}
          </button>
          <input ref={fileInput} type="file" multiple hidden onChange={(e) => { upload([...e.target.files]); e.target.value = "" }} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 text-sm">
        <button onClick={() => setCwd("/")} className="text-primary hover:underline">{roots[root]?.label || "Root"}</button>
        {crumbs.map((c, i) => (
          <React.Fragment key={i}>
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            <button onClick={() => setCwd("/" + crumbs.slice(0, i + 1).join("/"))} className="hover:underline">{c}</button>
          </React.Fragment>
        ))}
      </div>

      <div className={`overflow-hidden rounded-2xl ${glass}`}>
        {loading && <div className="flex items-center gap-2 p-3 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>}
        {cwd !== "/" && (
          <button onClick={() => setCwd(cwd.split("/").slice(0, -1).join("/") || "/")} className="flex w-full items-center gap-3 border-b border-border px-4 py-2.5 text-left text-sm text-muted-foreground hover:bg-secondary/30">
            <Folder className="h-4 w-4" /> ..
          </button>
        )}
        {entries.map((e) => (
          <div key={e.name} className="group flex items-center justify-between gap-3 border-b border-border px-4 py-2 last:border-0 hover:bg-secondary/20">
            <button
              onClick={() => (e.dir ? setCwd(join(e.name)) : canPreview(e) && setPreviewName(e.name))}
              className={`flex min-w-0 items-center gap-3 text-left text-sm ${e.dir || canPreview(e) ? "cursor-pointer" : "cursor-default"}`}
            >
              {e.dir ? <Folder className="h-4 w-4 shrink-0 text-amber-400" /> : <FileIcon className="h-4 w-4 shrink-0 text-muted-foreground" />}
              <span className="truncate">{e.name}</span>
            </button>
            <div className="flex shrink-0 items-center gap-3">
              <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">{fmtSize(e.size)}</span>
              <div className="flex items-center gap-1 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100">
                {!e.dir && <button onClick={() => download(e)} title="Download" className="rounded p-1.5 text-muted-foreground hover:text-foreground"><Download className="h-4 w-4" /></button>}
                <button onClick={() => rename(e)} title="Rename" className="rounded p-1.5 text-muted-foreground hover:text-foreground"><Pencil className="h-4 w-4" /></button>
                <button onClick={() => remove(e)} title="Delete" className="rounded p-1.5 text-muted-foreground hover:text-rose-400"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          </div>
        ))}
        {!loading && entries.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">This folder is empty.</p>}
      </div>

      {previewIndex >= 0 && (
        <FilePreview
          root={root}
          items={previewable}
          index={previewIndex}
          join={join}
          onIndex={(i) => setPreviewName(previewable[i].name)}
          onClose={() => setPreviewName(null)}
          onDownload={download}
        />
      )}
    </div>
  )
}

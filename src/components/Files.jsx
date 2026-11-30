import React, { useState, useEffect, useCallback, useRef } from "react"
import { Folder, File as FileIcon, Upload, FolderPlus, Download, Pencil, Trash2, ChevronRight, Loader2, HardDrive, Copy, Scissors, ClipboardPaste, FileEdit, Archive, X } from "lucide-react"
import { authFetch, getToken } from "../lib/api"
import { glass } from "./UIHelpers"
import { useToast } from "./Toast"
import { useConfirm } from "./ConfirmDialog"
import { openMenu } from "./ContextMenu"
import { FilePreview } from "./FilePreview"
import { FileEditor } from "./FileEditor"
import { FAB_EVENT } from "./Fab"

const PREVIEW_EXT = /\.(jpe?g|png|gif|webp|avif|bmp|mp4|m4v|webm|mkv|mov|ogv|mp3|flac|wav|ogg|opus|m4a|aac|pdf|txt|md|log|json|ya?ml|toml|ini|conf|env|csv|xml|sh|js|ts|py|css|html|srt|nfo)$/i
const EDIT_EXT = /\.(txt|md|log|json|ya?ml|toml|ini|conf|env|csv|xml|sh|js|ts|py|css|html|srt|nfo|service|timer|cfg|list|sql|rules)$|^(\.env.*|Dockerfile|compose\.ya?ml)$/i
const canEdit = (e) => !e.dir && (e.size ?? 0) <= 1024 * 1024 && EDIT_EXT.test(e.name)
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
  // The phone's floating + button asks this page to open the picker / make a folder.
  const fabActions = useRef({})
  useEffect(() => {
    const h = (e) => {
      if (e.detail === "upload") fileInput.current?.click()
      else if (e.detail === "new-folder") fabActions.current.mkdir?.()
    }
    window.addEventListener(FAB_EVENT, h)
    return () => window.removeEventListener(FAB_EVENT, h)
  }, [])

  const [roots, setRoots] = useState([])
  // Remember the drive and folder across refreshes.
  const saved = (() => { try { return JSON.parse(localStorage.getItem("homelab_files_location")) || {} } catch { return {} } })()
  const [root, setRoot] = useState(Number.isInteger(saved.root) ? saved.root : 0)
  const [cwd, setCwd] = useState(typeof saved.cwd === "string" ? saved.cwd : "/")
  useEffect(() => { try { localStorage.setItem("homelab_files_location", JSON.stringify({ root, cwd })) } catch { /* private mode */ } }, [root, cwd])
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(null)
  const [previewName, setPreviewName] = useState(null)
  const [editName, setEditName] = useState(null)
  const [selected, setSelected] = useState(() => new Set())
  const [clipboard, setClipboard] = useState(null) // { mode, root, paths }
  const [progress, setProgress] = useState(null) // { name, pct, index, total }
  const [dragging, setDragging] = useState(false)
  const [trashInfo, setTrashInfo] = useState({ items: 0, bytes: 0 })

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
      authFetch(`/api/files/trash?root=${root}`).then((r) => r.json()).then((t) => setTrashInfo({ items: t.items || 0, bytes: t.bytes || 0, capped: !!t.capped })).catch(() => {})
    } catch (err) {
      toast.error(err.message || "Cannot list folder")
      setCwd("/")
    } finally {
      setLoading(false)
    }
  }, [isAdmin, roots.length, root, cwd, toast])

  useEffect(() => { load() }, [load])
  useEffect(() => { setSelected(new Set()) }, [root, cwd])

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

  const emptyTrash = async () => {
    const ok = await askConfirm({
      title: "Empty the trash?",
      message: `This permanently erases ${trashInfo.items} item${trashInfo.items === 1 ? "" : "s"} (${trashInfo.capped ? "over " : ""}${fmtSize(trashInfo.bytes)}) from this drive's .trash folder. It cannot be undone.`,
      confirmLabel: "Erase forever",
      danger: true,
    })
    if (!ok) return
    const res = await authFetch("/api/files/empty-trash", json({ root }))
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return toast.error(data.message || "Could not empty the trash")
    toast.success(data.message || "Trash emptied")
    load()
  }

  const mkdir = async () => {
    const name = await askConfirm({ title: "New folder", confirmLabel: "Create", input: { placeholder: "Folder name" } })
    if (!name) return
    const res = await authFetch("/api/files/mkdir", json({ root, path: cwd, name }))
    if (!res.ok) return fail(res, "Could not create folder")
    load()
  }

  fabActions.current.mkdir = mkdir
  const rename = async (e) => {
    const newName = await askConfirm({ title: "Rename", confirmLabel: "Rename", input: { defaultValue: e.name } })
    if (!newName || newName === e.name) return
    const res = await authFetch("/api/files/rename", json({ root, path: join(e.name), newName }))
    if (!res.ok) return fail(res, "Rename failed")
    load()
  }

  const rowItems = (e) => [
    { header: e.name },
    { label: e.dir ? "Open folder" : "Preview", icon: e.dir ? Folder : FileIcon, disabled: !e.dir && !canPreview(e), onClick: () => (e.dir ? setCwd(join(e.name)) : setPreviewName(e.name)) },
    canEdit(e) && { label: "Edit", icon: FileEdit, onClick: () => setEditName(e.name) },
    { divider: true },
    { label: "Copy", icon: Copy, onClick: () => putOnClipboard("copy", [e.name]) },
    { label: "Cut", icon: Scissors, onClick: () => putOnClipboard("cut", [e.name]) },
    e.dir ? { label: "Download as zip", icon: Archive, onClick: () => downloadZip(e) } : { label: "Download", icon: Download, onClick: () => download(e) },
    { label: "Rename", icon: Pencil, onClick: () => rename(e) },
    { divider: true },
    { label: "Move to trash", icon: Trash2, danger: true, onClick: () => remove(e) },
  ]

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

  const sendOne = (f, index, total) =>
    new Promise((resolve) => {
      const xhr = new XMLHttpRequest()
      xhr.open("PUT", `/api/files/upload?root=${root}&path=${encodeURIComponent(cwd)}&name=${encodeURIComponent(f.name)}`)
      const t = getToken()
      if (t) xhr.setRequestHeader("Authorization", `Bearer ${t}`)
      xhr.setRequestHeader("Content-Type", "application/octet-stream")
      xhr.upload.onprogress = (ev) => ev.lengthComputable && setProgress({ name: f.name, pct: Math.round((ev.loaded / ev.total) * 100), index, total })
      xhr.onload = () => {
        if (xhr.status >= 300) {
          let msg = `Upload of ${f.name} failed`
          try { msg = JSON.parse(xhr.responseText).message || msg } catch { /* keep default */ }
          toast.error(msg)
        }
        resolve()
      }
      xhr.onerror = () => { toast.error(`Upload of ${f.name} failed`); resolve() }
      xhr.send(f)
    })

  const upload = async (files) => {
    const list = [...files].filter((f) => f.size >= 0 && f.name)
    for (let i = 0; i < list.length; i++) {
      setUploading(list[i].name)
      setProgress({ name: list[i].name, pct: 0, index: i + 1, total: list.length })
      await sendOne(list[i], i + 1, list.length)
    }
    setUploading(null)
    setProgress(null)
    load()
  }

  const onDrop = (ev) => {
    ev.preventDefault()
    setDragging(false)
    const files = [...(ev.dataTransfer?.files || [])].filter((f) => f.type || f.size > 0) // skip folders
    if (files.length) upload(files)
  }

  // ---- selection, copy / cut / paste ----
  const toggle = (name) => setSelected((prev) => { const n = new Set(prev); if (n.has(name)) n.delete(name); else n.add(name); return n })
  const allSelected = entries.length > 0 && selected.size === entries.length
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(entries.map((e) => e.name)))
  const picked = () => (selected.size ? [...selected] : [])

  const putOnClipboard = (mode, names) => {
    if (!names.length) return
    setClipboard({ mode, root, paths: names.map(join) })
    setSelected(new Set())
    toast.success(`${names.length} item${names.length > 1 ? "s" : ""} ${mode === "cut" ? "cut" : "copied"}. Open the destination folder and press Paste.`)
  }

  const paste = async () => {
    if (!clipboard) return
    if (clipboard.root !== root) return toast.error("Copy and move only work inside one drive")
    let failed = 0
    for (const p of clipboard.paths) {
      const res = await authFetch(`/api/files/${clipboard.mode === "cut" ? "move" : "copy"}`, json({ root, path: p, dest: cwd }))
      if (!res.ok) { failed++; await fail(res, `Could not paste ${p.split("/").pop()}`) }
    }
    if (clipboard.mode === "cut") setClipboard(null)
    if (!failed) toast.success("Done")
    load()
  }

  const removeMany = async (names) => {
    const ok = await askConfirm({
      title: `Delete ${names.length} item${names.length > 1 ? "s" : ""}?`,
      message: "They are moved to the .trash folder at the top of this drive, not erased.",
      confirmLabel: "Move to trash",
      danger: true,
    })
    if (!ok) return
    for (const n of names) {
      const res = await authFetch("/api/files/delete", json({ root, path: join(n) }))
      if (!res.ok) await fail(res, `Could not delete ${n}`)
    }
    setSelected(new Set())
    load()
  }

  const downloadZip = async (e) => {
    const res = await authFetch("/api/files/zip-ticket", json({ root, path: join(e.name) }))
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return toast.error(data.message || "Could not prepare the zip")
    const a = document.createElement("a")
    a.href = `/api/files/zip?ticket=${data.ticket}`
    document.body.appendChild(a)
    a.click()
    a.remove()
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
          {clipboard && (
            <button onClick={paste} className="flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
              <ClipboardPaste className="h-4 w-4" /> Paste {clipboard.paths.length} here
            </button>
          )}
          {trashInfo.items > 0 && (
            <button onClick={emptyTrash} className="flex items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/20">
              <Trash2 className="h-4 w-4" /> Empty trash ({fmtSize(trashInfo.bytes) || "0 B"})
            </button>
          )}
          <button onClick={mkdir} className="hidden items-center gap-1.5 md:flex rounded-xl border border-border bg-secondary/40 px-3 py-1.5 text-xs font-semibold hover:bg-secondary/70">
            <FolderPlus className="h-4 w-4" /> New folder
          </button>
          <button onClick={() => fileInput.current?.click()} disabled={!!uploading} className="hidden items-center gap-1.5 md:flex rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {uploading ? `Uploading ${progress?.index ?? 1}/${progress?.total ?? 1}` : "Upload"}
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

      {progress && (
        <div className="rounded-xl border border-border bg-card p-3 text-sm">
          <div className="flex justify-between gap-3"><span className="truncate">{progress.name}</span><span className="num text-muted-foreground">{progress.pct}%</span></div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress.pct}%` }} /></div>
        </div>
      )}

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm">
          <span className="mr-auto">{selected.size} selected</span>
          <button onClick={() => putOnClipboard("copy", picked())} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 hover:bg-secondary"><Copy className="h-4 w-4" /> Copy</button>
          <button onClick={() => putOnClipboard("cut", picked())} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 hover:bg-secondary"><Scissors className="h-4 w-4" /> Cut</button>
          <button onClick={() => removeMany(picked())} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-destructive hover:bg-secondary"><Trash2 className="h-4 w-4" /> Delete</button>
          <button onClick={() => setSelected(new Set())} aria-label="Clear selection" className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div
        className={`relative overflow-hidden rounded-2xl ${glass} ${dragging ? "ring-2 ring-primary" : ""}`}
        onDragOver={(ev) => { ev.preventDefault(); setDragging(true) }}
        onDragLeave={(ev) => ev.currentTarget.contains(ev.relatedTarget) || setDragging(false)}
        onDrop={onDrop}
      >
        {dragging && <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-background/80 text-sm font-medium">Drop files to upload to this folder</div>}
        {entries.length > 0 && (
          <label className="flex items-center gap-3 border-b border-border px-4 py-1.5 text-xs text-muted-foreground">
            <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Select all" /> Select all
          </label>
        )}
        {loading && <div className="flex items-center gap-2 p-3 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>}
        {cwd !== "/" && (
          <button onClick={() => setCwd(cwd.split("/").slice(0, -1).join("/") || "/")} className="flex w-full items-center gap-3 border-b border-border px-4 py-2.5 text-left text-sm text-muted-foreground hover:bg-secondary/30">
            <Folder className="h-4 w-4" /> ..
          </button>
        )}
        {entries.map((e) => (
          <div key={e.name} onContextMenu={(ev) => openMenu(ev, rowItems(e))} className={`group flex items-center justify-between gap-3 border-b border-border px-4 py-2 last:border-0 hover:bg-secondary/20 ${selected.has(e.name) ? "bg-primary/5" : ""}`}>
            <input type="checkbox" checked={selected.has(e.name)} onChange={() => toggle(e.name)} aria-label={`Select ${e.name}`} className="shrink-0" />
            <button
              onClick={() => (e.dir ? setCwd(join(e.name)) : canPreview(e) && setPreviewName(e.name))}
              className={`flex min-w-0 flex-1 items-center gap-3 text-left text-sm ${e.dir || canPreview(e) ? "cursor-pointer" : "cursor-default"}`}
            >
              {e.dir ? <Folder className="h-4 w-4 shrink-0 text-amber-400" /> : <FileIcon className="h-4 w-4 shrink-0 text-muted-foreground" />}
              <span className="truncate">{e.name}</span>
            </button>
            <div className="flex shrink-0 items-center gap-3">
              <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">{fmtSize(e.size)}</span>
              <div className="flex items-center gap-1 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                {canEdit(e) && <button onClick={() => setEditName(e.name)} title="Edit" className="rounded p-1.5 text-muted-foreground hover:text-foreground"><FileEdit className="h-4 w-4" /></button>}
                <button onClick={() => putOnClipboard("copy", [e.name])} title="Copy" className="rounded p-1.5 text-muted-foreground hover:text-foreground"><Copy className="h-4 w-4" /></button>
                <button onClick={() => putOnClipboard("cut", [e.name])} title="Cut" className="rounded p-1.5 text-muted-foreground hover:text-foreground"><Scissors className="h-4 w-4" /></button>
                {e.dir && <button onClick={() => downloadZip(e)} title="Download as zip" className="rounded p-1.5 text-muted-foreground hover:text-foreground"><Archive className="h-4 w-4" /></button>}
                {!e.dir && <button onClick={() => download(e)} title="Download" className="rounded p-1.5 text-muted-foreground hover:text-foreground"><Download className="h-4 w-4" /></button>}
                <button onClick={() => rename(e)} title="Rename" className="rounded p-1.5 text-muted-foreground hover:text-foreground"><Pencil className="h-4 w-4" /></button>
                <button onClick={() => remove(e)} title="Delete" className="rounded p-1.5 text-muted-foreground hover:text-rose-400"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          </div>
        ))}
        {!loading && entries.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">This folder is empty.</p>}
      </div>

      {editName && <FileEditor root={root} path={join(editName)} name={editName} onClose={() => { setEditName(null); load() }} />}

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

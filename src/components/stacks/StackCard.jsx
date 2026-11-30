import React from "react"
import { Layers, Play, Square, RotateCw, Download, Trash2, FileCode, Terminal } from "lucide-react"
import { OutputPane } from "../OutputPane"
import { CategoryTag } from "../UIHelpers"
import { ActionButton } from "./ActionButton"
import { STATE_STYLE, glass } from "./styles"

export function StackCard({ stack: s, isAdmin, output, logs, closeLogs, openLogs, openEditor, runAction, remove }) {
  const showOut = output.name === s.name && (output.text || output.running)
  return (
      <div className={`space-y-3 rounded-2xl p-4 ${glass}`}>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary ring-1 ring-primary/25">
              <Layers className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-base font-semibold">{s.name}</h3>
                {s.category && <CategoryTag category={s.category} />}
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATE_STYLE[s.state]}`}>
                  {s.state === "inactive" ? "Not deployed" : `${s.running}/${s.total} running`}
                </span>
                {!s.managed && (
                  <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground" title="Not in the stacks folder; actions only, no editing">
                    external
                  </span>
                )}
                {s.isSelf && <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">this app</span>}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {s.managed && (
              <ActionButton icon={FileCode} label={isAdmin ? "Edit" : "View"} onClick={() => openEditor(s.name)} disabled={!isAdmin} />
            )}
            <ActionButton icon={Terminal} label="Logs" disabled={!isAdmin || s.state === "inactive"} onClick={() => (logs.name === s.name ? closeLogs() : openLogs(s.name))} />
            <ActionButton icon={Play} label="Start" tone="green" disabled={!isAdmin || s.isSelf} onClick={() => runAction(s.name, s.state === "inactive" ? "up" : "start")} />
            <ActionButton icon={Square} label="Stop" disabled={!isAdmin || s.isSelf || s.state === "inactive"} onClick={() => runAction(s.name, "stop")} />
            <ActionButton icon={RotateCw} label="Restart" disabled={!isAdmin || s.isSelf || s.state === "inactive"} onClick={() => runAction(s.name, "restart")} />
            <ActionButton icon={Download} label="Update" disabled={!isAdmin || s.isSelf} onClick={() => runAction(s.name, "update")} />
            <ActionButton icon={Square} label="Down" tone="red" disabled={!isAdmin || s.isSelf || s.state === "inactive"} onClick={() => runAction(s.name, "down")} />
            {s.managed && (
              <ActionButton icon={Trash2} label="Delete" tone="red" disabled={!isAdmin || s.isSelf} onClick={() => remove(s.name)} />
            )}
          </div>
        </div>
        {showOut && <OutputPane text={output.text} running={output.running} />}
        {logs.name === s.name && (
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{logs.live ? "Live logs, newest at the bottom" : "Log stream ended"}</span>
              <button onClick={closeLogs} className="hover:text-foreground">Close logs</button>
            </div>
            <OutputPane text={logs.text || (logs.live ? "" : "No log output.")} running={logs.live} />
          </div>
        )}
      </div>
  )
}

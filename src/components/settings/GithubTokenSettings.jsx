import React, { useEffect, useState } from "react"
import { KeyRound } from "lucide-react"
import { Section } from "./Section"
import { authFetch } from "../../lib/api"
import { useToast } from "../Toast"

export function GithubTokenSettings({ isAdmin }) {
  const toast = useToast()
  const [isSet, setIsSet] = useState(false)
  const [value, setValue] = useState("")

  useEffect(() => {
    if (!isAdmin) return
    authFetch("/api/settings/github-token").then((r) => (r.ok ? r.json() : null)).then((d) => d && setIsSet(d.set)).catch(() => {})
  }, [isAdmin])

  if (!isAdmin) return null

  const save = async (token) => {
    const r = await authFetch("/api/settings/github-token", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) return toast.error(d.message || "Could not save the token")
    setIsSet(d.set)
    setValue("")
    toast.success(d.set ? "Token saved" : "Token removed")
  }

  return (
    <Section title="GitHub token" icon={KeyRound} description="Optional. GitHub limits update checks to 60 an hour per address. A token with no permissions raises that to 5000.">
      <div className="flex gap-2">
        <input
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={isSet ? "A token is saved" : "ghp_..."}
          autoComplete="off"
          className="h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-3 text-sm"
        />
        <button type="button" disabled={!value.trim()} onClick={() => save(value.trim())} className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">Save</button>
        {isSet && <button type="button" onClick={() => save("")} className="h-9 rounded-md border border-border px-4 text-sm">Remove</button>}
      </div>
    </Section>
  )
}

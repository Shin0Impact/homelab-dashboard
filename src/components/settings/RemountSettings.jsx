import React, { useEffect, useState } from "react"
import { authFetch } from "../../lib/api"
import { copyText } from "../../lib/clipboard"
import { useToast } from "../Toast"

const script = (key) => `# Run on the server as a user with sudo.
sudo tee /usr/local/bin/remount-drive >/dev/null <<'EOT'
#!/bin/bash
set -eu
mp="\${1:-}"
[[ "$mp" =~ ^/[A-Za-z0-9._/-]+$ ]] || { echo "bad mount point"; exit 2; }
awk -v m="$mp" '!/^[[:space:]]*#/ && $2==m {f=1} END{exit !f}' /etc/fstab || { echo "$mp is not in fstab"; exit 2; }
mountpoint -q -- "$mp" && { echo "already mounted"; exit 0; }
mount -- "$mp"
mountpoint -q -- "$mp" && echo "mounted $mp" || { echo "mount did not succeed"; exit 1; }
EOT
sudo tee /usr/local/bin/remount-gate >/dev/null <<'EOT'
#!/bin/bash
mp="\${SSH_ORIGINAL_COMMAND:-}"
[[ "$mp" =~ ^/[A-Za-z0-9._/-]+$ ]] || { echo "bad mount point"; exit 2; }
exec sudo -n /usr/local/bin/remount-drive "$mp"
EOT
sudo chown root:root /usr/local/bin/remount-drive /usr/local/bin/remount-gate
sudo chmod 755 /usr/local/bin/remount-drive /usr/local/bin/remount-gate
sudo useradd -m -s /bin/bash homelab-fix && sudo passwd -l homelab-fix
echo 'homelab-fix ALL=(root) NOPASSWD: /usr/local/bin/remount-drive' | sudo tee /etc/sudoers.d/homelab-remount >/dev/null
sudo chmod 440 /etc/sudoers.d/homelab-remount && sudo visudo -cf /etc/sudoers.d/homelab-remount
sudo install -d -m 700 -o homelab-fix -g homelab-fix /home/homelab-fix/.ssh
echo 'restrict,command="/usr/local/bin/remount-gate" ${key}' | sudo tee /home/homelab-fix/.ssh/authorized_keys >/dev/null
sudo chown homelab-fix:homelab-fix /home/homelab-fix/.ssh/authorized_keys && sudo chmod 600 /home/homelab-fix/.ssh/authorized_keys`

// Where the app should sign in to remount a drive, and the one-time steps on the server.
export function RemountSettings() {
  const toast = useToast()
  const [info, setInfo] = useState(null)
  const [f, setF] = useState({ host: window.location.hostname, port: "22", username: "homelab-fix" })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    authFetch("/api/remount/config").then((r) => r.json()).then((d) => {
      setInfo(d)
      if (d.config) setF({ host: d.config.host, port: String(d.config.port), username: d.config.username })
    }).catch(() => {})
  }, [])

  const save = async () => {
    setBusy(true)
    try {
      const r = await authFetch("/api/remount/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.message || "Could not save")
      setInfo((i) => ({ ...i, config: d.config }))
      toast.success("Saved")
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (!info) return null
  const input = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
  return (
    <div className="mt-5 space-y-3 border-t border-border pt-4">
      <div>
        <p className="text-sm font-medium">Remount a missing drive</p>
        <p className="text-xs text-muted-foreground">Adds a Remount button to the Drive watch warning. The app signs in to the server with its SSH key, which is limited to mounting a drive that is listed in fstab.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_6rem_1fr]">
        <label className="text-xs text-muted-foreground">Server address<input className={input} value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} /></label>
        <label className="text-xs text-muted-foreground">Port<input className={input} value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} /></label>
        <label className="text-xs text-muted-foreground">Account<input className={input} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></label>
      </div>
      <button onClick={save} disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">Save</button>
      {!info.hasKey ? (
        <p className="text-xs text-muted-foreground">There is no SSH key yet. Turn on the SSH terminal, create the server key on the SSH page, then come back for the setup steps.</p>
      ) : (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer text-sm text-foreground">Setup steps for the server</summary>
          <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-black/70 p-3 font-mono text-[11px] text-emerald-400">{script(info.publicKey || "<the public key from the SSH page>")}</pre>
          <button onClick={() => { copyText(script(info.publicKey || "")); toast.success("Copied") }} className="mt-2 rounded-lg border border-border px-3 py-1.5 text-sm text-foreground hover:bg-secondary">Copy the commands</button>
        </details>
      )}
    </div>
  )
}

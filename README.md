# Homelab OS

A self-hosted control panel for a Docker homelab: a Dockge-style stack manager,
a CasaOS-style app store and file manager, and a Homepage-style overview with
widgets, bookmarks and uptime checks.

## Features
- **Containers:** start/stop/restart, live logs, in-browser terminal
- **Stacks:** edit `compose.yaml` + `.env` in `/opt/stacks`, validate, deploy, update, roll back on failure
- **App Store:** one-click templates (Jellyfin, Navidrome, Uptime Kuma, Vaultwarden, ...) installed as ordinary stacks
- **Files:** browse, upload, download, rename; delete moves to `.trash`
- **Overview:** service widgets (AdGuard, qBittorrent, Immich, Frigate, Home Assistant), bookmarks, HTTP/TCP/container uptime monitors, and an Activity list that only shows apps with something to report (set up under Settings > Overview)
- **Host:** accurate RAM, disks, temperatures, Tailscale status
- Users with Admin/Viewer roles; sessions are revocable

## Install
On a fresh Debian or Ubuntu server:

```
curl -fsSL https://raw.githubusercontent.com/Shin0Impact/homelab-dashboard/revamp/install.sh | sudo bash
```

It installs Docker if needed, sets up `/opt/stacks` and `/opt/appdata`, starts the app and prints the
address. Open it and create the admin account. Run the same command later to update.
See [`deploy/INSTALL.md`](deploy/INSTALL.md) for what it does and the optional extras.

Environment: `PORT`, `PUID`, `PGID`, `STACKS_DIR`, `SELF_STACK`, `FILE_ROOTS`, `DISK_PATHS`,
`JWT_SECRET`, `TRUST_PROXY`, `ICON_BASE_URL`, `GITHUB_TOKEN`, `SSH_KEY_FILE`.

## Security notes
The container has access to the Docker socket, which is effectively root on the
host. Keep it off the public internet (Tailscale or LAN only) and create the
admin account immediately after first start.

## Demo
`VITE_DEMO_MODE=true npm run build` builds a backend-less demo.

## Development
`npm install && npm run dev` (frontend) and `cd server && npm install && npm run dev` (API).

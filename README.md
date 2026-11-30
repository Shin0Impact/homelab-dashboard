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

## Run it
See [`deploy/INSTALL.md`](deploy/INSTALL.md) for the server layout, or
`docker compose up -d --build` with the repo's `docker-compose.yml`.

Environment: `PORT`, `PUID`, `PGID`, `STACKS_DIR`, `SELF_STACK`, `FILE_ROOTS`, `DISK_PATHS`,
`JWT_SECRET`, `TRUST_PROXY`, `ICON_BASE_URL`.

## Security notes
The container has access to the Docker socket, which is effectively root on the
host. Keep it off the public internet (Tailscale or LAN only) and create the
admin account immediately after first start.

## Demo
`VITE_DEMO_MODE=true npm run build` builds a backend-less demo.

## Development
`npm install && npm run dev` (frontend) and `cd server && npm install && npm run dev` (API).

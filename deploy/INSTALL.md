# Install on a server (Debian or Ubuntu)

```
curl -fsSL https://raw.githubusercontent.com/Shin0Impact/homelab-dashboard/revamp/install.sh | sudo bash
```

Then open the address it prints and create the admin account. The first visitor becomes the admin, so do it right away.

## What the installer does

1. Installs Docker (and the Compose plugin) if they are missing.
2. Creates `/opt/stacks/homelab-dashboard` and `/opt/appdata/homelab-dashboard/data`, owned by the user who ran `sudo`.
3. Writes `/opt/stacks/homelab-dashboard/compose.yaml`. It downloads the ready-made image, or builds from GitHub if the image can't be downloaded.
4. Starts the app and waits until it answers.

Running it again updates the app and leaves your compose file alone. You can also update from Settings, Updates.

The dashboard can control Docker, which is the same as root on the server. Keep it on your home network or Tailscale and never expose it to the internet.

## Optional extras

All of these are edits to `/opt/stacks/homelab-dashboard/compose.yaml`, followed by `docker compose up -d`.

- **More drives in Files:** add them to `FILE_ROOTS` as `path=Label`, comma separated, and mount them under `volumes:`.
- **The whole server in Files (admins only):** uncomment `- /:/hostfs`. A System tab appears.
- **SSH page:** open it and press Create server key, then add the key to your account with your password once.
- **Update checks hitting GitHub's limit:** add `- GITHUB_TOKEN=<token>` (a token with no scopes).
- **Disk health (SMART):** list your disks under `devices:` and add `SYS_RAWIO` to `cap_add`. Find them with `lsblk -d -o NAME,MODEL`. NVMe drives also need `SYS_ADMIN`.
- **Run without root:** set `PUID` and `PGID` (use `id -u` and `id -g`).
- **Remote access:** install Tailscale on the server before or after; if it is present when the installer first runs, the compose file mounts it so the Network page works.

## The ready-made image

GitHub Actions publishes `ghcr.io/shin0impact/homelab-dashboard`. If the installer says it is building instead, make the package public once:
GitHub, your profile, Packages, `homelab-dashboard`, Package settings, change visibility.
Change `:revamp` to `:latest` in the compose file once the branch is merged to `main`.

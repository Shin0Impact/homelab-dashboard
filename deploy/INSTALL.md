# Install on the server (Debian + Docker + Dockge layout)

No `.env` file is needed.

1. In Dockge create a stack named `homelab-dashboard` and paste
   `deploy/compose.yaml` into it (the name must match, the dashboard uses it
   to avoid stopping itself).
2. On the server: `mkdir -p /opt/appdata/homelab-dashboard/data`
3. Press Deploy. The first build takes a minute or two.
4. Open `http://<server>:3333` and create the admin account immediately
   (the first visitor becomes the admin).

By default the app runs as root, like Dockge. To run unprivileged, uncomment
`PUID` and `PGID` in the compose file (use `id -u` / `id -g`); the container
fixes the data folder ownership and joins the Docker socket group itself.

Updating: the image is built from GitHub, so Dockge's Update button does not
rebuild it. Run `docker compose build --no-cache && docker compose up -d` in
`/opt/stacks/homelab-dashboard`.

## Updating with Dockge's Update button

The default `compose.yaml` builds from GitHub, so Dockge's Update (which only pulls) can't refresh it.
After you push, GitHub Actions publishes `ghcr.io/shin0impact/homelab-dashboard`. To use it:

1. On GitHub, open the repo's Packages, then `homelab-dashboard`, then Package settings, and make it public.
2. Paste `deploy/compose.ghcr.yaml` into the stack instead of `compose.yaml`.
3. From then on, Update in Dockge pulls the new image and recreates the container.

Change `:revamp` to `:latest` once the branch is merged to `main`.

## Disk health (SMART)

Optional. List your disks in the `devices:` block of the compose file and add `SYS_RAWIO` to `cap_add`
(NVMe drives also need `SYS_ADMIN`). Metrics then shows temperature, power-on time and warnings per disk.

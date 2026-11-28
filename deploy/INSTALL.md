# Install on the server (Debian + Docker + Dockge layout)

Run on the server, as your normal user:

```bash
sudo mkdir -p /opt/appdata/homelab-dashboard/{src,data} /opt/stacks/homelab-dashboard
sudo chown -R $USER:$USER /opt/appdata/homelab-dashboard /opt/stacks/homelab-dashboard

# 1. put the source in place (tarball copied over with scp, or a git clone)
tar -xzf ~/homelab-dashboard.tar.gz -C /opt/appdata/homelab-dashboard/src

# 2. stack files
cp /opt/appdata/homelab-dashboard/src/deploy/compose.yaml /opt/stacks/homelab-dashboard/compose.yaml
cat > /opt/stacks/homelab-dashboard/.env <<ENV
PUID=$(id -u)
PGID=$(id -g)
DOCKER_GID=$(getent group docker | cut -d: -f3)
PORT=3333
ENV

# 3. build and start
cd /opt/stacks/homelab-dashboard && docker compose up -d --build
```

Open `http://10.0.0.224:3333` and create the admin account straight away
(the first visitor becomes the admin). It will also show up in Dockge.

Updating: replace the source in `/opt/appdata/homelab-dashboard/src`, then
`docker compose up -d --build` in the stack folder. The dashboard cannot
redeploy itself from its own UI.

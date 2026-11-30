import { common, port } from "./fields.js";

// Apps that need more than one container, host networking or devices.
export const MULTI = [
  {
    id: "frigate", name: "Frigate", category: "Security", icon: "frigate",
    description: "Camera recorder with object detection. Add your cameras in its config file after the first start.",
    fields: [port(5000), { key: "RECORDINGS_DIR", label: "Recordings folder", default: "/srv/data/frigate", help: "Where clips and recordings are kept" }, ...common],
    compose: `services:
  frigate:
    image: ghcr.io/blakeblackshear/frigate:stable
    container_name: frigate
    restart: unless-stopped
    shm_size: "256mb"
    # Intel graphics (VAAPI) speeds up decoding: uncomment these two lines.
    # devices:
    #   - /dev/dri/renderD128:/dev/dri/renderD128
    ports:
      - "\${WEB_PORT}:5000"
      - "8554:8554"
    environment:
      - TZ=\${TZ}
    volumes:
      - /etc/localtime:/etc/localtime:ro
      - \${APPDATA}/frigate:/config
      - \${RECORDINGS_DIR}:/media/frigate
      - type: tmpfs
        target: /tmp/cache
        tmpfs:
          size: 1000000000
`,
  },
  {
    id: "immich", name: "Immich", category: "Files & Photos", icon: "immich",
    description: "Photo and video library with phone backup, face and object search. Runs four containers; pinned to v3 by default; compare with Immich's own compose file before moving to a newer major version.",
    fields: [
      port(2283),
      { key: "UPLOAD_DIR", label: "Photo library folder", default: "/srv/data/immich", help: "Original photos and videos are stored here" },
      { key: "DB_PASSWORD", label: "Database password", default: "postgres", secret: true, help: "Letters and numbers only. Keep the old one if you restore a database backup" },
      { key: "IMMICH_VERSION", label: "Immich version", default: "v3", help: "A major version such as v3, or release for the newest" },
      ...common,
    ],
    compose: `services:
  immich-server:
    image: ghcr.io/immich-app/immich-server:\${IMMICH_VERSION}
    container_name: immich_server
    restart: unless-stopped
    depends_on:
      - redis
      - database
    ports:
      - "\${WEB_PORT}:2283"
    environment:
      - TZ=\${TZ}
      - DB_HOSTNAME=database
      - DB_USERNAME=postgres
      - DB_PASSWORD=\${DB_PASSWORD}
      - DB_DATABASE_NAME=immich
    volumes:
      - \${UPLOAD_DIR}:/data
      - /etc/localtime:/etc/localtime:ro
  immich-machine-learning:
    image: ghcr.io/immich-app/immich-machine-learning:\${IMMICH_VERSION}
    container_name: immich_machine_learning
    restart: unless-stopped
    volumes:
      - \${APPDATA}/immich/model-cache:/cache
  redis:
    image: docker.io/valkey/valkey:8-bookworm
    container_name: immich_redis
    restart: unless-stopped
    healthcheck:
      test: redis-cli ping || exit 1
  database:
    image: ghcr.io/immich-app/postgres:14-vectorchord0.4.3-pgvectors0.2.0
    container_name: immich_postgres
    restart: unless-stopped
    environment:
      - POSTGRES_USER=postgres
      - POSTGRES_PASSWORD=\${DB_PASSWORD}
      - POSTGRES_DB=immich
      - POSTGRES_INITDB_ARGS=--data-checksums
    volumes:
      - \${APPDATA}/immich/postgres:/var/lib/postgresql/data
    shm_size: 128mb
`,
  },
  {
    id: "homeassistant", name: "Home Assistant", category: "Smart Home", icon: "home-assistant",
    description: "Smart home hub for lights, sensors, Zigbee and automations. Uses the host network so it can find devices; it listens on port 8123.",
    fields: [...common],
    compose: `services:
  homeassistant:
    image: ghcr.io/home-assistant/home-assistant:stable
    container_name: homeassistant
    restart: unless-stopped
    privileged: true
    network_mode: host
    environment:
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/homeassistant:/config
      - /etc/localtime:/etc/localtime:ro
      - /run/dbus:/run/dbus:ro
`,
  },
  {
    id: "adguardhome", name: "AdGuard Home", category: "Network", icon: "adguard-home",
    description: "Network-wide ad and tracker blocking DNS. Uses the host network (port 53). Open port 3000 for first-time setup.",
    fields: [...common],
    compose: `services:
  adguardhome:
    image: adguard/adguardhome:latest
    container_name: adguardhome
    restart: unless-stopped
    network_mode: host
    environment:
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/adguardhome/work:/opt/adguardhome/work
      - \${APPDATA}/adguardhome/conf:/opt/adguardhome/conf
`,
  },
  {
    id: "kopia", name: "Kopia", category: "Files & Photos", icon: "kopia",
    description: "Fast encrypted backups with deduplication. Back up PCs over SFTP or keep a repository on this server.",
    fields: [
      port(51515),
      { key: "REPO_DIR", label: "Backup repository folder", default: "/srv/data/backups/kopia", help: "Backups are stored here" },
      { key: "SOURCE_DIR", label: "Folder to back up", default: "/opt/appdata", help: "Mounted read-only" },
      { key: "UI_USER", label: "Web login name", default: "admin" },
      { key: "UI_PASSWORD", label: "Web login password", default: "", secret: true, required: true, help: "Choose one. Required" },
      { key: "REPO_PASSWORD", label: "Repository password", default: "", secret: true, required: true, help: "Encrypts the backups. Write it down: without it they cannot be restored" },
      ...common,
    ],
    compose: `services:
  kopia:
    image: kopia/kopia:latest
    container_name: kopia
    restart: unless-stopped
    command:
      - server
      - start
      - --disable-csrf-token-checks
      - --insecure
      - --address=0.0.0.0:51515
      - --server-username=\${UI_USER}
      - --server-password=\${UI_PASSWORD}
    ports:
      - "\${WEB_PORT}:51515"
    environment:
      - KOPIA_PASSWORD=\${REPO_PASSWORD}
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/kopia/config:/app/config
      - \${APPDATA}/kopia/cache:/app/cache
      - \${APPDATA}/kopia/logs:/app/logs
      - \${REPO_DIR}:/repository
      - \${SOURCE_DIR}:/data:ro
`,
  },
  {
    id: "aiostreams", name: "AIOStreams", category: "Media", icon: "stremio",
    description: "Combines many Stremio addons into one, with your own sorting and filters.",
    fields: [
      port(3000),
      { key: "SECRET_KEY", label: "Secret key", default: "", secret: true, required: true, generate: true, help: "64 hex characters. Make one with: openssl rand -hex 32" },
      { key: "BASE_URL", label: "Address you open it at", default: "http://localhost:3000", help: "Include the port; use your Tailscale name if you reach it that way" },
      ...common,
    ],
    compose: `services:
  aiostreams:
    image: ghcr.io/viren070/aiostreams:latest
    container_name: aiostreams
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:3000"
    environment:
      - SECRET_KEY=\${SECRET_KEY}
      - BASE_URL=\${BASE_URL}
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/aiostreams:/app/data
`,
  },
  {
    id: "portainer", name: "Portainer", category: "Infra", icon: "portainer",
    description: "Web UI for Docker containers, images and volumes.",
    fields: [port(9000), ...common],
    compose: `services:
  portainer:
    image: portainer/portainer-ce:latest
    container_name: portainer
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:9000"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - \${APPDATA}/portainer:/data
`,
  },
  {
    id: "dockge", name: "Dockge", category: "Infra", icon: "dockge",
    description: "Simple compose stack manager. Reads the same stacks folder as this dashboard.",
    fields: [port(5001), { key: "STACKS_DIR", label: "Stacks folder", default: "/opt/stacks", help: "Same folder as this dashboard's stacks" }, ...common],
    compose: `services:
  dockge:
    image: louislam/dockge:1
    container_name: dockge
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:5001"
    environment:
      - DOCKGE_STACKS_DIR=\${STACKS_DIR}
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - \${APPDATA}/dockge:/app/data
      - \${STACKS_DIR}:\${STACKS_DIR}
`,
  },
  {
    id: "nginx-proxy-manager", name: "Nginx Proxy Manager", category: "Network", icon: "nginx-proxy-manager",
    description: "Reverse proxy with a web UI and free HTTPS certificates. Ports 80 and 443 must be free; admin UI on the web port.",
    fields: [port(81), ...common],
    compose: `services:
  nginx-proxy-manager:
    image: jc21/nginx-proxy-manager:latest
    container_name: nginx-proxy-manager
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
      - "\${WEB_PORT}:81"
    environment:
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/nginx-proxy-manager/data:/data
      - \${APPDATA}/nginx-proxy-manager/letsencrypt:/etc/letsencrypt
`,
  },
];

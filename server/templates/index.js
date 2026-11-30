// Curated one-click app templates. Compose files use ${VARS} that are written
// to the stack's .env on install, so everything stays editable afterwards.
// Layout follows the server convention: app data in ${APPDATA}/<app>, media
// from ${MEDIA_DIR}.
const common = [
  { key: "APPDATA", label: "App data folder", default: "/opt/appdata", help: "Configs/databases are stored under <folder>/<app>" },
  { key: "TZ", label: "Timezone", default: "UTC", help: "Filled in from this browser by default" },
];
const lsio = [
  { key: "PUID", label: "User ID", default: "1000", help: "Output of: id -u" },
  { key: "PGID", label: "Group ID", default: "1000", help: "Output of: id -g" },
];
const media = { key: "MEDIA_DIR", label: "Media folder", default: "/srv/data", help: "Mounted into the app" };
const port = (def) => ({ key: "WEB_PORT", label: "Web port", default: String(def) });

// Single-container apps. ${WEB_PORT} is the host port; the container side is fixed.
const simple = ({ id, name, category, description, image, internal, volumes = [], env = [], extraFields = [], defaultPort, lsioUser = false, extra = "" }) => ({
  id, name, category, icon: id, description,
  fields: [port(defaultPort), ...extraFields, ...(lsioUser ? lsio : []), ...common],
  compose: `services:
  ${id}:
    image: ${image}
    container_name: ${id}
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:${internal}"
${extra}    environment:
${[...(lsioUser ? ["PUID=\${PUID}", "PGID=\${PGID}"] : []), "TZ=\${TZ}", ...env].map((e) => `      - ${e}`).join("\n")}
${volumes.length ? `    volumes:\n${volumes.map((v) => `      - ${v}`).join("\n")}\n` : ""}`,
});
const mediaField = (key, label, def) => ({ key, label, default: def, help: "Mounted into the app" });

const EXTRA = [
  simple({ id: "jellyseerr", name: "Jellyseerr", category: "Media", description: "Request movies and shows for Jellyfin, Sonarr and Radarr.", image: "fallenbagel/jellyseerr:latest", internal: 5055, defaultPort: 5055, volumes: ["${APPDATA}/jellyseerr:/app/config"], env: ["LOG_LEVEL=info"] }),
  {
    ...simple({ id: "qbittorrent", name: "qBittorrent", category: "Downloads", description: "Torrent client with a web UI.", image: "lscr.io/linuxserver/qbittorrent:latest", internal: 8080, defaultPort: 8080, lsioUser: true, volumes: ["${APPDATA}/qbittorrent:/config", "${DOWNLOADS_DIR}:/downloads"], env: ["WEBUI_PORT=8080"], extraFields: [mediaField("DOWNLOADS_DIR", "Downloads folder", "/srv/data/downloads")], extra: '      - "6881:6881"\n      - "6881:6881/udp"\n' }),
  },
  simple({ id: "bazarr", name: "Bazarr", category: "Media", description: "Subtitles for Sonarr and Radarr libraries.", image: "lscr.io/linuxserver/bazarr:latest", internal: 6767, defaultPort: 6767, lsioUser: true, volumes: ["${APPDATA}/bazarr:/config", "${MEDIA_DIR}:/data"], extraFields: [media] }),
  simple({ id: "lidarr", name: "Lidarr", category: "Media", description: "Music collection manager for Usenet and torrents.", image: "lscr.io/linuxserver/lidarr:latest", internal: 8686, defaultPort: 8686, lsioUser: true, volumes: ["${APPDATA}/lidarr:/config", "${MEDIA_DIR}:/data"], extraFields: [media] }),
  simple({ id: "audiobookshelf", name: "Audiobookshelf", category: "Media", description: "Audiobook and podcast server with mobile apps.", image: "ghcr.io/advplyr/audiobookshelf:latest", internal: 80, defaultPort: 13378, volumes: ["${APPDATA}/audiobookshelf/config:/config", "${APPDATA}/audiobookshelf/metadata:/metadata", "${BOOKS_DIR}:/audiobooks", "${PODCASTS_DIR}:/podcasts"], extraFields: [mediaField("BOOKS_DIR", "Audiobooks folder", "/srv/data/audiobooks"), mediaField("PODCASTS_DIR", "Podcasts folder", "/srv/data/podcasts")] }),
  simple({ id: "freshrss", name: "FreshRSS", category: "Productivity", description: "Self-hosted RSS reader.", image: "lscr.io/linuxserver/freshrss:latest", internal: 80, defaultPort: 8084, lsioUser: true, volumes: ["${APPDATA}/freshrss:/config"] }),
  simple({ id: "linkding", name: "linkding", category: "Productivity", description: "Bookmark manager with search and tags.", image: "sissbruecken/linkding:latest", internal: 9090, defaultPort: 9091, volumes: ["${APPDATA}/linkding:/etc/linkding/data"] }),
  simple({ id: "mealie", name: "Mealie", category: "Productivity", description: "Recipe manager and meal planner.", image: "ghcr.io/mealie-recipes/mealie:latest", internal: 9000, defaultPort: 9925, volumes: ["${APPDATA}/mealie:/app/data"], env: ["ALLOW_SIGNUP=false", "BASE_URL=http://localhost:${WEB_PORT}"] }),
  simple({ id: "actual", name: "Actual Budget", category: "Productivity", description: "Local-first personal finance and budgeting.", image: "actualbudget/actual-server:latest", internal: 5006, defaultPort: 5006, volumes: ["${APPDATA}/actual:/data"] }),
  simple({ id: "stirling-pdf", name: "Stirling PDF", category: "Tools", description: "Merge, split, convert and OCR PDFs in the browser.", image: "stirlingtools/stirling-pdf:latest", internal: 8080, defaultPort: 8085, volumes: ["${APPDATA}/stirling-pdf/configs:/configs", "${APPDATA}/stirling-pdf/tessdata:/usr/share/tessdata"], env: ["DOCKER_ENABLE_SECURITY=false"] }),
  simple({ id: "changedetection", name: "changedetection.io", category: "Monitoring", description: "Watch web pages and get told when they change.", image: "ghcr.io/dgtlmoon/changedetection.io:latest", internal: 5000, defaultPort: 5001, volumes: ["${APPDATA}/changedetection:/datastore"] }),
  simple({ id: "pairdrop", name: "PairDrop", category: "Files & Photos", description: "Send files between phones and PCs on your network, straight from the browser.", image: "lscr.io/linuxserver/pairdrop:latest", internal: 3000, defaultPort: 8088, lsioUser: true }),
  simple({ id: "overseerr", name: "Overseerr", category: "Media", description: "Request movies and shows for Plex.", image: "lscr.io/linuxserver/overseerr:latest", internal: 5055, defaultPort: 5056, lsioUser: true, volumes: ["${APPDATA}/overseerr:/config"] }),
  simple({ id: "plex", name: "Plex", category: "Media", description: "Media server for movies, shows, music and photos.", image: "lscr.io/linuxserver/plex:latest", internal: 32400, defaultPort: 32400, lsioUser: true, volumes: ["${APPDATA}/plex:/config", "${MEDIA_DIR}:/media"], env: ["VERSION=docker"], extraFields: [media] }),
  simple({ id: "tautulli", name: "Tautulli", category: "Media", description: "Watch history and stats for Plex.", image: "lscr.io/linuxserver/tautulli:latest", internal: 8181, defaultPort: 8181, lsioUser: true, volumes: ["${APPDATA}/tautulli:/config"] }),
  simple({ id: "calibre-web", name: "Calibre-Web", category: "Media", description: "Browse and read your ebook library.", image: "lscr.io/linuxserver/calibre-web:latest", internal: 8083, defaultPort: 8083, lsioUser: true, volumes: ["${APPDATA}/calibre-web:/config", "${BOOKS_DIR}:/books"], extraFields: [mediaField("BOOKS_DIR", "Books folder", "/srv/data/books")] }),
  simple({ id: "sabnzbd", name: "SABnzbd", category: "Downloads", description: "Usenet downloader with a web UI.", image: "lscr.io/linuxserver/sabnzbd:latest", internal: 8080, defaultPort: 8089, lsioUser: true, volumes: ["${APPDATA}/sabnzbd:/config", "${DOWNLOADS_DIR}:/downloads"], extraFields: [mediaField("DOWNLOADS_DIR", "Downloads folder", "/srv/data/downloads")] }),
  simple({ id: "transmission", name: "Transmission", category: "Downloads", description: "Lightweight torrent client.", image: "lscr.io/linuxserver/transmission:latest", internal: 9091, defaultPort: 9092, lsioUser: true, volumes: ["${APPDATA}/transmission:/config", "${DOWNLOADS_DIR}:/downloads"], extraFields: [mediaField("DOWNLOADS_DIR", "Downloads folder", "/srv/data/downloads")], extra: '      - "51413:51413"\n      - "51413:51413/udp"\n' }),
  simple({ id: "metube", name: "MeTube", category: "Downloads", description: "Download videos and audio from YouTube and many other sites.", image: "ghcr.io/alexta69/metube:latest", internal: 8081, defaultPort: 8081, volumes: ["${DOWNLOADS_DIR}:/downloads"], env: ["DOWNLOAD_DIR=/downloads"], extraFields: [mediaField("DOWNLOADS_DIR", "Downloads folder", "/srv/data/downloads/metube")] }),
  simple({ id: "flaresolverr", name: "FlareSolverr", category: "Downloads", description: "Helper that lets Prowlarr get past Cloudflare checks.", image: "ghcr.io/flaresolverr/flaresolverr:latest", internal: 8191, defaultPort: 8191, env: ["LOG_LEVEL=info"] }),
  simple({ id: "duplicati", name: "Duplicati", category: "Files & Photos", description: "Scheduled, encrypted backups to local folders or the cloud.", image: "lscr.io/linuxserver/duplicati:latest", internal: 8200, defaultPort: 8200, lsioUser: true, volumes: ["${APPDATA}/duplicati:/config", "${BACKUPS_DIR}:/backups", "${SOURCE_DIR}:/source:ro"], extraFields: [mediaField("BACKUPS_DIR", "Backups folder", "/srv/data/backups"), mediaField("SOURCE_DIR", "Folder to back up", "/opt/appdata")] }),
  simple({ id: "wikijs", name: "Wiki.js", category: "Productivity", description: "Wiki for notes and documentation.", image: "lscr.io/linuxserver/wikijs:latest", internal: 3000, defaultPort: 3002, lsioUser: true, volumes: ["${APPDATA}/wikijs/config:/config", "${APPDATA}/wikijs/data:/data"] }),
  simple({ id: "librespeed", name: "LibreSpeed", category: "Network", description: "Speed test for your home network.", image: "lscr.io/linuxserver/librespeed:latest", internal: 80, defaultPort: 8090, lsioUser: true, volumes: ["${APPDATA}/librespeed:/config"] }),
  simple({ id: "cyberchef", name: "CyberChef", category: "Tools", description: "Encode, decode and convert data in the browser.", image: "ghcr.io/gchq/cyberchef:latest", internal: 80, defaultPort: 8091 }),
  simple({ id: "excalidraw", name: "Excalidraw", category: "Productivity", description: "Virtual whiteboard for sketches and diagrams.", image: "excalidraw/excalidraw:latest", internal: 80, defaultPort: 8092 }),
  simple({ id: "ntfy", name: "ntfy", category: "Monitoring", description: "Push notifications to your phone via simple HTTP.", image: "binwiederhier/ntfy:latest", internal: 80, defaultPort: 8086, volumes: ["${APPDATA}/ntfy/cache:/var/cache/ntfy", "${APPDATA}/ntfy/etc:/etc/ntfy"], extra: "    command: serve\n" }),
  simple({ id: "gotify", name: "Gotify", category: "Monitoring", description: "Self-hosted push notification server.", image: "gotify/server:latest", internal: 80, defaultPort: 8087, volumes: ["${APPDATA}/gotify:/app/data"] }),
];


// Apps that need more than one container, host networking or devices.
const HEAVY = [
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

// Apps from the owner's previous server, rebuilt as templates.
const MORE = [
  {
    id: "lidarr-youtube-downloader", name: "Lidarr YouTube Downloader", category: "Media", icon: "lidarr",
    description: "Fills in missing Lidarr albums from YouTube. Needs Lidarr's API key and a cookies.txt file in its config folder.",
    fields: [
      port(5005),
      { key: "LIDARR_URL", label: "Lidarr address", default: "http://host.docker.internal:8686", help: "Reachable from this container; the default works when Lidarr is on this server" },
      { key: "LIDARR_API_KEY", label: "Lidarr API key", default: "", secret: true, required: true, help: "Lidarr > Settings > General" },
      { key: "MUSIC_DIR", label: "Music folder", default: "/srv/data/music", help: "The same folder Lidarr and Navidrome use" },
      ...common,
    ],
    compose: `services:
  lidarr-youtube-downloader:
    image: angrido/lidarr-downloader:latest
    container_name: lidarr-youtube-downloader
    restart: unless-stopped
    extra_hosts:
      - "host.docker.internal:host-gateway"
    ports:
      - "\${WEB_PORT}:5000"
    environment:
      - LIDARR_URL=\${LIDARR_URL}
      - LIDARR_API_KEY=\${LIDARR_API_KEY}
      - DOWNLOAD_PATH=/music
      - LIDARR_MUSIC_PATH=/music
      - MATCH_THRESHOLD=70
      - COOKIES_FILE=/config/cookies.txt
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/lidarr-youtube-downloader:/config
      - \${MUSIC_DIR}:/music
`,
  },
  {
    id: "slskd", name: "slskd", category: "Downloads", icon: "slskd",
    description: "Soulseek client with a web UI. Good for finding rare music that Lidarr cannot.",
    fields: [
      port(5030),
      { key: "WEB_USER", label: "Web login name", default: "admin" },
      { key: "WEB_PASSWORD", label: "Web login password", default: "", secret: true, required: true, help: "Choose one. Required" },
      { key: "SLSK_USER", label: "Soulseek account name", default: "", required: true, help: "Any free name; it is created on first connect" },
      { key: "SLSK_PASSWORD", label: "Soulseek account password", default: "", secret: true, required: true },
      { key: "DOWNLOADS_DIR", label: "Downloads folder", default: "/srv/data/downloads/slskd", help: "Mounted into the app" },
      ...lsio, ...common,
    ],
    compose: `services:
  slskd:
    image: slskd/slskd:latest
    container_name: slskd
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:5030"
      - "50300:50300"
    environment:
      - PUID=\${PUID}
      - PGID=\${PGID}
      - TZ=\${TZ}
      - SLSKD_USERNAME=\${WEB_USER}
      - SLSKD_PASSWORD=\${WEB_PASSWORD}
      - SLSKD_SLSK_USERNAME=\${SLSK_USER}
      - SLSKD_SLSK_PASSWORD=\${SLSK_PASSWORD}
    volumes:
      - \${APPDATA}/slskd:/app
      - \${DOWNLOADS_DIR}:/app/downloads
`,
  },
  {
    id: "searxng", name: "SearXNG", category: "Tools", icon: "searxng",
    description: "Private search engine that mixes results from many sites and tracks nothing.",
    fields: [
      port(8080),
      { key: "SECRET", label: "Secret key", default: "", secret: true, required: true, generate: true, help: "Any long random text. Make one with: openssl rand -hex 32" },
      { key: "BASE_URL", label: "Address you open it at", default: "http://localhost:8080/", help: "Include the port and a trailing slash" },
      ...common,
    ],
    compose: `services:
  searxng:
    image: docker.io/searxng/searxng:latest
    container_name: searxng
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:8080"
    environment:
      - SEARXNG_BASE_URL=\${BASE_URL}
      - SEARXNG_SECRET=\${SECRET}
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/searxng:/etc/searxng:rw
`,
  },
  {
    id: "homarr", name: "Homarr", category: "Productivity", icon: "homarr",
    description: "Customisable start page with app tiles and live widgets.",
    fields: [
      port(7575),
      { key: "ENCRYPTION_KEY", label: "Encryption key", default: "", secret: true, required: true, generate: true, help: "64 hex characters. Make one with: openssl rand -hex 32" },
      ...common,
    ],
    compose: `services:
  homarr:
    image: ghcr.io/homarr-labs/homarr:latest
    container_name: homarr
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:7575"
    environment:
      - SECRET_ENCRYPTION_KEY=\${ENCRYPTION_KEY}
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/homarr:/appdata
`,
  },
  {
    id: "n8n", name: "n8n", category: "Automation", icon: "n8n",
    description: "Workflow automation with a visual editor. Cookies are set for plain http so it works over your home network.",
    fields: [port(5678), ...common],
    compose: `services:
  n8n:
    image: docker.n8n.io/n8nio/n8n:latest
    container_name: n8n
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:5678"
    environment:
      - N8N_SECURE_COOKIE=false
      - GENERIC_TIMEZONE=\${TZ}
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/n8n:/home/node/.n8n
`,
  },
  {
    id: "open-webui", name: "Open WebUI", category: "AI", icon: "open-webui",
    description: "Chat interface for local AI models. Point it at Ollama running here or on another PC.",
    fields: [
      port(3000),
      { key: "OLLAMA_URL", label: "Ollama address", default: "http://host.docker.internal:11434", help: "Use your PC's address if Ollama runs there" },
      ...common,
    ],
    compose: `services:
  open-webui:
    image: ghcr.io/open-webui/open-webui:main
    container_name: open-webui
    restart: unless-stopped
    extra_hosts:
      - "host.docker.internal:host-gateway"
    ports:
      - "\${WEB_PORT}:8080"
    environment:
      - OLLAMA_BASE_URL=\${OLLAMA_URL}
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/open-webui:/app/backend/data
`,
  },
];

export const TEMPLATES = [
  {
    id: "jellyfin", name: "Jellyfin", category: "Media", icon: "jellyfin",
    description: "Free media server for movies, shows and music.",
    fields: [port(8096), media, ...common],
    compose: `services:
  jellyfin:
    image: jellyfin/jellyfin:latest
    container_name: jellyfin
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:8096"
    environment:
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/jellyfin/config:/config
      - \${APPDATA}/jellyfin/cache:/cache
      - \${MEDIA_DIR}:/media:ro
`,
  },
  {
    id: "navidrome", name: "Navidrome", category: "Media", icon: "navidrome",
    description: "Self-hosted music streaming server (Subsonic compatible).",
    fields: [port(4533), { ...media, key: "MUSIC_DIR", label: "Music folder", default: "/srv/data/music" }, ...common],
    compose: `services:
  navidrome:
    image: deluan/navidrome:latest
    container_name: navidrome
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:4533"
    environment:
      - TZ=\${TZ}
      - ND_LOGLEVEL=info
    volumes:
      - \${APPDATA}/navidrome:/data
      - \${MUSIC_DIR}:/music:ro
`,
  },
  {
    id: "uptime-kuma", name: "Uptime Kuma", category: "Monitoring", icon: "uptime-kuma",
    description: "Uptime monitoring with notifications.",
    fields: [port(3001), ...common],
    compose: `services:
  uptime-kuma:
    image: louislam/uptime-kuma:1
    container_name: uptime-kuma
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:3001"
    environment:
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/uptime-kuma:/app/data
`,
  },
  {
    id: "vaultwarden", name: "Vaultwarden", category: "Security", icon: "vaultwarden",
    description: "Bitwarden-compatible password manager. Browsers need HTTPS (e.g. via Tailscale) to use the web vault.",
    fields: [port(8222), ...common],
    compose: `services:
  vaultwarden:
    image: vaultwarden/server:latest
    container_name: vaultwarden
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:80"
    environment:
      - TZ=\${TZ}
      - SIGNUPS_ALLOWED=false
    volumes:
      - \${APPDATA}/vaultwarden:/data
`,
  },
  {
    id: "syncthing", name: "Syncthing", category: "Files & Photos", icon: "syncthing",
    description: "Continuous peer-to-peer file synchronisation.",
    fields: [port(8384), ...lsio, ...common],
    compose: `services:
  syncthing:
    image: lscr.io/linuxserver/syncthing:latest
    container_name: syncthing
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:8384"
      - "22000:22000/tcp"
      - "22000:22000/udp"
      - "21027:21027/udp"
    environment:
      - PUID=\${PUID}
      - PGID=\${PGID}
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/syncthing:/config
      - \${APPDATA}/syncthing/data:/data1
`,
  },
  {
    id: "dozzle", name: "Dozzle", category: "Monitoring", icon: "dozzle",
    description: "Lightweight real-time Docker log viewer.",
    fields: [port(8888), ...common],
    compose: `services:
  dozzle:
    image: amir20/dozzle:latest
    container_name: dozzle
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:8080"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
`,
  },
  {
    id: "memos", name: "Memos", category: "Productivity", icon: "memos",
    description: "Private notes and quick capture.",
    fields: [port(5230), ...common],
    compose: `services:
  memos:
    image: neosmemo/memos:stable
    container_name: memos
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:5230"
    volumes:
      - \${APPDATA}/memos:/var/opt/memos
`,
  },
  {
    id: "it-tools", name: "IT Tools", category: "Tools", icon: "it-tools",
    description: "Handy developer and sysadmin utilities in the browser.",
    fields: [port(8081)],
    compose: `services:
  it-tools:
    image: corentinth/it-tools:latest
    container_name: it-tools
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:80"
`,
  },
  ...[
    ["radarr", "Radarr", 7878, "Movie collection manager."],
    ["sonarr", "Sonarr", 8989, "TV series collection manager."],
    ["prowlarr", "Prowlarr", 9696, "Indexer manager for the *arr apps."],
  ].map(([id, name, p, description]) => ({
    id, name, category: id === "prowlarr" ? "Downloads" : "Media", icon: id, description,
    fields: [port(p), ...(id === "prowlarr" ? [] : [media]), ...lsio, ...common],
    compose: `services:
  ${id}:
    image: lscr.io/linuxserver/${id}:latest
    container_name: ${id}
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:${p}"
    environment:
      - PUID=\${PUID}
      - PGID=\${PGID}
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/${id}:/config
${id === "prowlarr" ? "" : "      - ${MEDIA_DIR}:/data\n"}`,
  })),
  ...HEAVY,
  ...MORE,
  ...EXTRA,
];

export function renderEnv(template, values = {}) {
  return (
    template.fields
      .map((f) => `${f.key}=${String(values[f.key] ?? f.default).replace(/[\r\n]/g, "")}`)
      .join("\n") + "\n"
  );
}

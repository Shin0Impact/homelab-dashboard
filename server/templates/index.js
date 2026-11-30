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
const media = { key: "MEDIA_DIR", label: "Media folder", default: "/mnt/4TB1", help: "Mounted into the app" };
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
    ...simple({ id: "qbittorrent", name: "qBittorrent", category: "Downloads", description: "Torrent client with a web UI.", image: "lscr.io/linuxserver/qbittorrent:latest", internal: 8080, defaultPort: 8080, lsioUser: true, volumes: ["${APPDATA}/qbittorrent:/config", "${DOWNLOADS_DIR}:/downloads"], env: ["WEBUI_PORT=8080"], extraFields: [mediaField("DOWNLOADS_DIR", "Downloads folder", "/mnt/4TB1/downloads")], extra: '      - "6881:6881"\n      - "6881:6881/udp"\n' }),
  },
  simple({ id: "bazarr", name: "Bazarr", category: "Media", description: "Subtitles for Sonarr and Radarr libraries.", image: "lscr.io/linuxserver/bazarr:latest", internal: 6767, defaultPort: 6767, lsioUser: true, volumes: ["${APPDATA}/bazarr:/config", "${MEDIA_DIR}:/data"], extraFields: [media] }),
  simple({ id: "lidarr", name: "Lidarr", category: "Media", description: "Music collection manager for Usenet and torrents.", image: "lscr.io/linuxserver/lidarr:latest", internal: 8686, defaultPort: 8686, lsioUser: true, volumes: ["${APPDATA}/lidarr:/config", "${MEDIA_DIR}:/data"], extraFields: [media] }),
  simple({ id: "audiobookshelf", name: "Audiobookshelf", category: "Media", description: "Audiobook and podcast server with mobile apps.", image: "ghcr.io/advplyr/audiobookshelf:latest", internal: 80, defaultPort: 13378, volumes: ["${APPDATA}/audiobookshelf/config:/config", "${APPDATA}/audiobookshelf/metadata:/metadata", "${BOOKS_DIR}:/audiobooks", "${PODCASTS_DIR}:/podcasts"], extraFields: [mediaField("BOOKS_DIR", "Audiobooks folder", "/mnt/4TB1/audiobooks"), mediaField("PODCASTS_DIR", "Podcasts folder", "/mnt/4TB1/podcasts")] }),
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
  simple({ id: "calibre-web", name: "Calibre-Web", category: "Media", description: "Browse and read your ebook library.", image: "lscr.io/linuxserver/calibre-web:latest", internal: 8083, defaultPort: 8083, lsioUser: true, volumes: ["${APPDATA}/calibre-web:/config", "${BOOKS_DIR}:/books"], extraFields: [mediaField("BOOKS_DIR", "Books folder", "/mnt/4TB1/books")] }),
  simple({ id: "sabnzbd", name: "SABnzbd", category: "Downloads", description: "Usenet downloader with a web UI.", image: "lscr.io/linuxserver/sabnzbd:latest", internal: 8080, defaultPort: 8089, lsioUser: true, volumes: ["${APPDATA}/sabnzbd:/config", "${DOWNLOADS_DIR}:/downloads"], extraFields: [mediaField("DOWNLOADS_DIR", "Downloads folder", "/mnt/4TB1/downloads")] }),
  simple({ id: "transmission", name: "Transmission", category: "Downloads", description: "Lightweight torrent client.", image: "lscr.io/linuxserver/transmission:latest", internal: 9091, defaultPort: 9092, lsioUser: true, volumes: ["${APPDATA}/transmission:/config", "${DOWNLOADS_DIR}:/downloads"], extraFields: [mediaField("DOWNLOADS_DIR", "Downloads folder", "/mnt/4TB1/downloads")], extra: '      - "51413:51413"\n      - "51413:51413/udp"\n' }),
  simple({ id: "metube", name: "MeTube", category: "Downloads", description: "Download videos and audio from YouTube and many other sites.", image: "ghcr.io/alexta69/metube:latest", internal: 8081, defaultPort: 8081, volumes: ["${DOWNLOADS_DIR}:/downloads"], env: ["DOWNLOAD_DIR=/downloads"], extraFields: [mediaField("DOWNLOADS_DIR", "Downloads folder", "/mnt/4TB1/downloads/metube")] }),
  simple({ id: "flaresolverr", name: "FlareSolverr", category: "Downloads", description: "Helper that lets Prowlarr get past Cloudflare checks.", image: "ghcr.io/flaresolverr/flaresolverr:latest", internal: 8191, defaultPort: 8191, env: ["LOG_LEVEL=info"] }),
  simple({ id: "duplicati", name: "Duplicati", category: "Files & Photos", description: "Scheduled, encrypted backups to local folders or the cloud.", image: "lscr.io/linuxserver/duplicati:latest", internal: 8200, defaultPort: 8200, lsioUser: true, volumes: ["${APPDATA}/duplicati:/config", "${BACKUPS_DIR}:/backups", "${SOURCE_DIR}:/source:ro"], extraFields: [mediaField("BACKUPS_DIR", "Backups folder", "/mnt/4TB1/backups"), mediaField("SOURCE_DIR", "Folder to back up", "/opt/appdata")] }),
  simple({ id: "wikijs", name: "Wiki.js", category: "Productivity", description: "Wiki for notes and documentation.", image: "lscr.io/linuxserver/wikijs:latest", internal: 3000, defaultPort: 3002, lsioUser: true, volumes: ["${APPDATA}/wikijs/config:/config", "${APPDATA}/wikijs/data:/data"] }),
  simple({ id: "librespeed", name: "LibreSpeed", category: "Network", description: "Speed test for your home network.", image: "lscr.io/linuxserver/librespeed:latest", internal: 80, defaultPort: 8090, lsioUser: true, volumes: ["${APPDATA}/librespeed:/config"] }),
  simple({ id: "cyberchef", name: "CyberChef", category: "Tools", description: "Encode, decode and convert data in the browser.", image: "ghcr.io/gchq/cyberchef:latest", internal: 80, defaultPort: 8091 }),
  simple({ id: "excalidraw", name: "Excalidraw", category: "Productivity", description: "Virtual whiteboard for sketches and diagrams.", image: "excalidraw/excalidraw:latest", internal: 80, defaultPort: 8092 }),
  simple({ id: "ntfy", name: "ntfy", category: "Monitoring", description: "Push notifications to your phone via simple HTTP.", image: "binwiederhier/ntfy:latest", internal: 80, defaultPort: 8086, volumes: ["${APPDATA}/ntfy/cache:/var/cache/ntfy", "${APPDATA}/ntfy/etc:/etc/ntfy"], extra: "    command: serve\n" }),
  simple({ id: "gotify", name: "Gotify", category: "Monitoring", description: "Self-hosted push notification server.", image: "gotify/server:latest", internal: 80, defaultPort: 8087, volumes: ["${APPDATA}/gotify:/app/data"] }),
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
    fields: [port(4533), { ...media, key: "MUSIC_DIR", label: "Music folder", default: "/mnt/4TB1/music" }, ...common],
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
  ...EXTRA,
];

export function renderEnv(template, values = {}) {
  return (
    template.fields
      .map((f) => `${f.key}=${String(values[f.key] ?? f.default).replace(/[\r\n]/g, "")}`)
      .join("\n") + "\n"
  );
}

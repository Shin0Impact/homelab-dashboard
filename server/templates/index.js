// Curated one-click app templates. Compose files use ${VARS} that are written
// to the stack's .env on install, so everything stays editable afterwards.
// Layout follows the server convention: app data in ${APPDATA}/<app>, media
// from ${MEDIA_DIR}.
const common = [
  { key: "APPDATA", label: "App data folder", default: "/opt/appdata", help: "Configs/databases are stored under <folder>/<app>" },
  { key: "TZ", label: "Timezone", default: "Asia/Jerusalem" },
];
const lsio = [
  { key: "PUID", label: "User ID", default: "1000", help: "Output of: id -u" },
  { key: "PGID", label: "Group ID", default: "1000", help: "Output of: id -g" },
];
const media = { key: "MEDIA_DIR", label: "Media folder", default: "/mnt/4TB1", help: "Mounted into the app" };
const port = (def) => ({ key: "WEB_PORT", label: "Web port", default: String(def) });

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
    fields: [port(4533), { ...media, key: "MUSIC_DIR", label: "Music folder", default: "/mnt/4TB1/music-stack/music" }, ...common],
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
    id: "uptime-kuma", name: "Uptime Kuma", category: "Infra", icon: "uptime-kuma",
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
    id: "vaultwarden", name: "Vaultwarden", category: "Infra", icon: "vaultwarden",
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
    id: "syncthing", name: "Syncthing", category: "Infra", icon: "syncthing",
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
    id: "dozzle", name: "Dozzle", category: "Infra", icon: "dozzle",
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
    id: "it-tools", name: "IT Tools", category: "Productivity", icon: "it-tools",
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
    id, name, category: "Media", icon: id, description,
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
];

export function renderEnv(template, values = {}) {
  return (
    template.fields
      .map((f) => `${f.key}=${String(values[f.key] ?? f.default).replace(/[\r\n]/g, "")}`)
      .join("\n") + "\n"
  );
}

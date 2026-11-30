import { common, lsio, port } from "./fields.js";

export const EXTRAS = [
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

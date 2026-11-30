import { simple, secretField, mediaField, lsio, common, port } from "./fields.js";

const ADMIN_PASSWORD = secretField("ADMIN_PASSWORD", "Admin password");
const FILES = mediaField("FILES_DIR", "Files folder", "/srv/data/files");

// Files, productivity, tools and downloads.
export const DATA = [
  // ---- Files & Photos
  simple({ id: "nextcloud", name: "Nextcloud", category: "Files & Photos", description: "Files, calendar, contacts and notes with phone and desktop apps. Uses a built-in database, which is fine for a household.", image: "nextcloud:latest", internal: 80, defaultPort: 8095, env: ["NEXTCLOUD_ADMIN_USER=${ADMIN_USER}", "NEXTCLOUD_ADMIN_PASSWORD=${ADMIN_PASSWORD}", "NEXTCLOUD_TRUSTED_DOMAINS=${TRUSTED_DOMAINS}"], extraFields: [{ key: "ADMIN_USER", label: "Admin username", default: "admin" }, ADMIN_PASSWORD, { key: "TRUSTED_DOMAINS", label: "Addresses you open it at", default: "localhost", help: "Space separated: the server's IP, its Tailscale name, your domain" }], volumes: ["${APPDATA}/nextcloud:/var/www/html"] }),
  simple({ id: "photoprism", name: "PhotoPrism", category: "Files & Photos", description: "Photo library with face and place search.", image: "photoprism/photoprism:latest", internal: 2342, defaultPort: 2342, env: ["PHOTOPRISM_ADMIN_USER=admin", "PHOTOPRISM_ADMIN_PASSWORD=${ADMIN_PASSWORD}", "PHOTOPRISM_AUTH_MODE=password", "PHOTOPRISM_SITE_URL=http://localhost:${WEB_PORT}/", "PHOTOPRISM_DATABASE_DRIVER=sqlite"], extraFields: [secretField("ADMIN_PASSWORD", "Admin password", "At least 8 characters. Pick one or press Generate"), mediaField("PHOTOS_DIR", "Photos folder", "/srv/data/photos")], volumes: ["${PHOTOS_DIR}:/photoprism/originals", "${APPDATA}/photoprism:/photoprism/storage"] }),
  {
    id: "paperless-ngx", name: "Paperless-ngx", category: "Files & Photos", icon: "paperless-ngx",
    description: "Scan, tag and search your paper documents.",
    fields: [
      port(8000),
      { key: "ADMIN_USER", label: "Admin username", default: "admin" },
      ADMIN_PASSWORD,
      secretField("SECRET_KEY", "Secret key", "Any long random text. Make one with: openssl rand -hex 32"),
      mediaField("DOCS_DIR", "Documents folder", "/srv/data/paperless"),
      ...lsio, ...common,
    ],
    compose: `services:
  broker:
    image: redis:7
    container_name: paperless-broker
    restart: unless-stopped
    volumes:
      - \${APPDATA}/paperless/redis:/data
  paperless-ngx:
    image: ghcr.io/paperless-ngx/paperless-ngx:latest
    container_name: paperless-ngx
    restart: unless-stopped
    depends_on:
      - broker
    ports:
      - "\${WEB_PORT}:8000"
    environment:
      - PAPERLESS_REDIS=redis://broker:6379
      - PAPERLESS_SECRET_KEY=\${SECRET_KEY}
      - PAPERLESS_ADMIN_USER=\${ADMIN_USER}
      - PAPERLESS_ADMIN_PASSWORD=\${ADMIN_PASSWORD}
      - PAPERLESS_TIME_ZONE=\${TZ}
      - USERMAP_UID=\${PUID}
      - USERMAP_GID=\${PGID}
    volumes:
      - \${APPDATA}/paperless/data:/usr/src/paperless/data
      - \${DOCS_DIR}/media:/usr/src/paperless/media
      - \${DOCS_DIR}/export:/usr/src/paperless/export
      - \${DOCS_DIR}/consume:/usr/src/paperless/consume
`,
  },
  simple({ id: "copyparty", name: "copyparty", category: "Files & Photos", description: "Fast file server with uploads, resumable transfers and a web page.", image: "copyparty/ac:latest", internal: 3923, defaultPort: 3923, command: "-a ${FILES_USER}:${FILES_PASSWORD} -v /w::A,${FILES_USER}", extraFields: [FILES, { key: "FILES_USER", label: "Username", default: "admin" }, secretField("FILES_PASSWORD", "Password")], volumes: ["${FILES_DIR}:/w", "${APPDATA}/copyparty:/cfg"] }),
  simple({ id: "filestash", name: "Filestash", category: "Files & Photos", description: "Web file manager that also reaches SFTP, S3 and other servers. Set its admin password at /admin on the first visit.", image: "machines/filestash:latest", internal: 8334, defaultPort: 8334, volumes: ["${APPDATA}/filestash:/app/data/state"] }),
  simple({ id: "samba", name: "Samba", category: "Files & Photos", portLabel: "Share port", description: "Windows network share for a folder on this server.", image: "dockurr/samba:latest", internal: 445, defaultPort: 445, env: ["USER=${SMB_USER}", "PASS=${SMB_PASSWORD}"], extraFields: [FILES, { key: "SMB_USER", label: "Username", default: "share" }, secretField("SMB_PASSWORD", "Password")], volumes: ["${FILES_DIR}:/storage"] }),

  // ---- Productivity
  simple({ id: "vikunja", name: "Vikunja", category: "Productivity", description: "To-do lists and projects with boards and reminders.", image: "vikunja/vikunja:latest", internal: 3456, defaultPort: 3456, runAs: true, env: ["VIKUNJA_SERVICE_JWTSECRET=${JWT_SECRET}", "VIKUNJA_SERVICE_PUBLICURL=${PUBLIC_URL}", "VIKUNJA_DATABASE_TYPE=sqlite", "VIKUNJA_DATABASE_PATH=/db/vikunja.db"], extraFields: [secretField("JWT_SECRET", "Secret key", "Any long random text. Make one with: openssl rand -hex 32"), { key: "PUBLIC_URL", label: "Address you open it at", default: "http://localhost:3456/", help: "Include the port and a trailing slash" }], volumes: ["${APPDATA}/vikunja/files:/app/vikunja/files", "${APPDATA}/vikunja/db:/db"] }),
  simple({ id: "trilium", name: "Trilium Notes", category: "Productivity", description: "Hierarchical note-taking for large personal knowledge bases.", image: "triliumnext/notes:latest", internal: 8080, defaultPort: 8089, volumes: ["${APPDATA}/trilium:/home/node/trilium-data"] }),
  simple({ id: "wallos", name: "Wallos", category: "Productivity", description: "Track subscriptions and what they cost each month.", image: "bellamy/wallos:latest", internal: 80, defaultPort: 8282, volumes: ["${APPDATA}/wallos/db:/var/www/html/db", "${APPDATA}/wallos/logos:/var/www/html/images/uploads/logos"] }),
  simple({ id: "silverbullet", name: "SilverBullet", category: "Productivity", description: "Markdown notes that you can script, kept as plain files.", image: "ghcr.io/silverbulletmd/silverbullet:latest", internal: 3000, defaultPort: 3004, env: ["SB_USER=${SB_USER}:${SB_PASSWORD}"], extraFields: [{ key: "SB_USER", label: "Username", default: "admin" }, secretField("SB_PASSWORD", "Password")], volumes: ["${APPDATA}/silverbullet:/space"] }),

  // ---- Tools
  simple({ id: "omni-tools", name: "Omni Tools", category: "Tools", description: "Dozens of small file, image, text and video tools that run in your browser.", image: "iib0011/omni-tools:latest", internal: 80, defaultPort: 8093 }),
  simple({ id: "drawio", name: "draw.io", category: "Tools", description: "Diagrams and flowcharts, with no account.", image: "jgraph/drawio:latest", internal: 8080, defaultPort: 8094 }),
  simple({ id: "homebox", name: "Homebox", category: "Tools", description: "Inventory of the things in your home, with photos, warranties and labels.", image: "ghcr.io/sysadminsmedia/homebox:latest", internal: 7745, defaultPort: 7745, env: ["HBOX_OPTIONS_ALLOW_REGISTRATION=true"], volumes: ["${APPDATA}/homebox:/data"] }),
  simple({ id: "privatebin", name: "PrivateBin", category: "Tools", description: "Paste site where the server never sees what you paste.", image: "privatebin/nginx-fpm-alpine:latest", internal: 8080, defaultPort: 8096, runAs: true, volumes: ["${APPDATA}/privatebin:/srv/data"] }),
  simple({ id: "convertx", name: "ConvertX", category: "Tools", description: "Convert files between more than a thousand formats.", image: "ghcr.io/c4illin/convertx:latest", internal: 3000, defaultPort: 3005, env: ["JWT_SECRET=${JWT_SECRET}", "HTTP_ALLOWED=true"], extraFields: [secretField("JWT_SECRET", "Secret key", "Any long random text. Make one with: openssl rand -hex 32")], volumes: ["${APPDATA}/convertx:/app/data"] }),
  simple({ id: "microbin", name: "MicroBin", category: "Tools", description: "Share text, files and links with short links that can expire.", image: "danielszabo99/microbin:latest", internal: 8080, defaultPort: 8097, env: ["MICROBIN_ADMIN_USERNAME=${ADMIN_USER}", "MICROBIN_ADMIN_PASSWORD=${ADMIN_PASSWORD}", "MICROBIN_EDITABLE=true", "MICROBIN_HIDE_LOGO=false"], extraFields: [{ key: "ADMIN_USER", label: "Admin username", default: "admin" }, ADMIN_PASSWORD], volumes: ["${APPDATA}/microbin:/app/microbin_data"] }),
  {
    id: "cups", name: "CUPS print server", category: "Tools", icon: "cups",
    description: "Shares a printer with every phone and computer on your network. Epson EcoTank and most modern printers work without a driver: add them as an IPP Everywhere printer at ipp://printer-address/ipp/print. Its page is on port 631, so stop any CUPS already running on the server first.",
    fields: [
      { key: "CUPS_ADMIN", label: "Admin username", default: "admin" },
      secretField("CUPS_PASSWORD", "Admin password"),
      ...common,
    ],
    compose: `services:
  cups:
    image: olbat/cupsd:latest
    container_name: cups
    restart: unless-stopped
    network_mode: host
    environment:
      - CUPSADMIN=\${CUPS_ADMIN}
      - CUPSPASSWORD=\${CUPS_PASSWORD}
      - TZ=\${TZ}
    volumes:
      - cups-config:/etc/cups
volumes:
  cups-config:
`,
  },

  // ---- Downloads
  simple({ id: "nzbget", name: "NZBGet", category: "Downloads", description: "Efficient Usenet downloader.", image: "lscr.io/linuxserver/nzbget:latest", internal: 6789, defaultPort: 6789, lsioUser: true, env: ["NZBGET_USER=${NZB_USER}", "NZBGET_PASS=${NZB_PASSWORD}"], extraFields: [{ key: "NZB_USER", label: "Username", default: "admin" }, secretField("NZB_PASSWORD", "Password"), mediaField("DOWNLOADS_DIR", "Downloads folder", "/srv/data/downloads")], volumes: ["${APPDATA}/nzbget:/config", "${DOWNLOADS_DIR}:/downloads"] }),
  simple({ id: "jackett", name: "Jackett", category: "Downloads", description: "Turns torrent sites into one search API for Sonarr and Radarr. Set an admin password on its page after installing.", image: "lscr.io/linuxserver/jackett:latest", internal: 9117, defaultPort: 9117, lsioUser: true, volumes: ["${APPDATA}/jackett:/config", "${DOWNLOADS_DIR}:/downloads"], extraFields: [mediaField("DOWNLOADS_DIR", "Downloads folder", "/srv/data/downloads")] }),
  simple({ id: "deluge", name: "Deluge", category: "Downloads", description: "Torrent client with plugins. The first sign-in password is deluge, so change it in Preferences.", image: "lscr.io/linuxserver/deluge:latest", internal: 8112, defaultPort: 8112, lsioUser: true, extra: '      - "6882:6881"\n      - "6882:6881/udp"\n', volumes: ["${APPDATA}/deluge:/config", "${DOWNLOADS_DIR}:/downloads"], extraFields: [mediaField("DOWNLOADS_DIR", "Downloads folder", "/srv/data/downloads")] }),
  simple({ id: "pinchflat", name: "Pinchflat", category: "Downloads", description: "Keeps copies of YouTube channels and playlists you follow.", image: "ghcr.io/kieraneglin/pinchflat:latest", internal: 8945, defaultPort: 8945, volumes: ["${APPDATA}/pinchflat:/config", "${DOWNLOADS_DIR}:/downloads"], extraFields: [mediaField("DOWNLOADS_DIR", "Downloads folder", "/srv/data/downloads/youtube")] }),
  {
    id: "aria2", name: "Aria2 and AriaNg", category: "Downloads", icon: "aria2",
    description: "Download manager for links, magnets and torrents, with a web page.",
    fields: [
      port(6880),
      { key: "RPC_PORT", label: "Aria2 port", default: "6800", help: "AriaNg connects to this port" },
      secretField("RPC_SECRET", "RPC secret", "Any long random text. AriaNg asks for it on first open"),
      mediaField("DOWNLOADS_DIR", "Downloads folder", "/srv/data/downloads"),
      ...lsio, ...common,
    ],
    compose: `services:
  aria2:
    image: p3terx/aria2-pro:latest
    container_name: aria2
    restart: unless-stopped
    ports:
      - "\${RPC_PORT}:6800"
    environment:
      - PUID=\${PUID}
      - PGID=\${PGID}
      - RPC_SECRET=\${RPC_SECRET}
      - TZ=\${TZ}
    volumes:
      - \${APPDATA}/aria2:/config
      - \${DOWNLOADS_DIR}:/downloads
  ariang:
    image: p3terx/ariang:latest
    container_name: ariang
    restart: unless-stopped
    ports:
      - "\${WEB_PORT}:6880"
`,
  },
];

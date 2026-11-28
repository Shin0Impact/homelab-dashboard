import Docker from "dockerode";

const isWindows = process.platform === "win32";

export const docker = new Docker(
  isWindows
    ? { socketPath: "//./pipe/docker_engine" }
    : { socketPath: "/var/run/docker.sock" },
);

// First match wins, so specific apps come before generic ones. Matched against
// "<container or stack name> <image>".
const CATEGORY_RULES = [
  ["AI", /open-?webui|ollama|localai|comfyui|stable-diffusion|(^|[^a-z0-9])ai([^a-z0-9]|$)/],
  ["Smart Home", /home-?assistant|zigbee2mqtt|mosquitto|esphome|node-red|zwave|matter-server/],
  ["Security", /frigate|go2rtc|vaultwarden|bitwarden|authelia|authentik|crowdsec|zoneminder/],
  ["Downloads", /qbittorrent|transmission|deluge|sabnzbd|nzbget|aria2|slskd|jackett|flaresolverr|metube|prowlarr/],
  ["Media", /jellyfin|plex|emby|navidrome|lidarr|radarr|sonarr|bazarr|jellyseerr|overseerr|tautulli|audiobookshelf|kavita|komga|calibre|beets|music|podcast/],
  ["Files & Photos", /immich|photoprism|nextcloud|syncthing|filebrowser|samba|seafile|paperless|pairdrop|kopia|duplicati|restic|borg/],
  ["Network", /adguard|pihole|unbound|tailscale|headscale|wireguard|nginx|traefik|caddy|cloudflared|librespeed|speedtest|openspeedtest/],
  ["Monitoring", /uptime-?kuma|grafana|prometheus|netdata|dozzle|portainer|dockge|glances|beszel|ntfy|gotify|changedetection|loki|scrutiny/],
  ["Automation", /n8n|huginn|activepieces|windmill/],
  ["Productivity", /freshrss|linkding|mealie|actual|memos|wiki|bookstack|joplin|vikunja|homepage|homarr|excalidraw/],
  ["Tools", /it-tools|stirling|cyberchef|code-server/],
];

// Returns a category for a name/image string, or null when nothing matches.
export function categoryFor(text) {
  const t = String(text || "").toLowerCase();
  for (const [category, re] of CATEGORY_RULES) if (re.test(t)) return category;
  return null;
}

// A stack is named for its app, so the name wins; otherwise the first image
// that is a real app (not a database or cache helper) decides.
export function inferStackCategory(name, images = []) {
  return categoryFor(name) || images.map(categoryFor).find(Boolean) || "Infra";
}

const CATEGORY_ICONS = {
  AI: "bot", Media: "music", Downloads: "download", Security: "video",
  "Smart Home": "workflow", Automation: "workflow",
};

export function inferCategoryAndIcon(rawName, image = "") {
  const nameLower = rawName.toLowerCase();
  const imageLower = image.toLowerCase();
  const fullText = `${nameLower} ${imageLower}`;

  let iconName = "";

  if (fullText.includes("open-webui") || fullText.includes("openwebui"))
    iconName = "open-webui";
  else if (fullText.includes("adguard")) iconName = "adguard-home";
  else if (fullText.includes("uptime-kuma") || fullText.includes("uptime_kuma"))
    iconName = "uptime-kuma";
  else if (
    fullText.includes("home-assistant") ||
    fullText.includes("homeassistant")
  )
    iconName = "home-assistant";
  else if (fullText.includes("nextcloud")) iconName = "nextcloud";
  else if (fullText.includes("immich")) iconName = "immich";
  else if (fullText.includes("frigate")) iconName = "frigate";
  else if (fullText.includes("navidrome")) iconName = "navidrome";
  else if (fullText.includes("mosquitto")) iconName = "mosquitto";
  else if (fullText.includes("redis") || fullText.includes("valkey"))
    iconName = "redis";
  else if (fullText.includes("postgres")) iconName = "postgresql";
  else if (fullText.includes("lidarr")) iconName = "lidarr";
  else {
    let clean = nameLower
      .replace(/^(big-bear|docker|my|local)[-_]/, "")
      .replace(/[-_](main|app|server|container|service|1|2|3)$/g, "");
    iconName = clean.replace(/[-_]/g, "");
  }

  const dashboardIconBase =
    process.env.ICON_BASE_URL ||
    "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png";

  const category = categoryFor(fullText) || "Infra";
  const fallbackIcon = CATEGORY_ICONS[category] || "container";

  return {
    category,
    icon: fallbackIcon,
    iconUrl: `${dashboardIconBase}/${iconName}.png`,
  };
}

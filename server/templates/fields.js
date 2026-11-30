// Shared form fields and the helper for single-container apps.
// Compose files use ${VARS} that are written to the stack's .env on install.
export const common = [
  { key: "APPDATA", label: "App data folder", default: "/opt/appdata", help: "Configs/databases are stored under <folder>/<app>" },
  { key: "TZ", label: "Timezone", default: "UTC", help: "Filled in from this browser by default" },
];
export const lsio = [
  { key: "PUID", label: "User ID", default: "1000", help: "Output of: id -u" },
  { key: "PGID", label: "Group ID", default: "1000", help: "Output of: id -g" },
];
export const media = { key: "MEDIA_DIR", label: "Media folder", default: "/srv/data", help: "Mounted into the app" };
export const port = (def) => ({ key: "WEB_PORT", label: "Web port", default: String(def) });

// Single-container apps. ${WEB_PORT} is the host port; the container side is fixed.
export const simple = ({ id, name, category, description, image, internal, volumes = [], env = [], extraFields = [], defaultPort, lsioUser = false, extra = "" }) => ({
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
${[...(lsioUser ? ["PUID=${PUID}", "PGID=${PGID}"] : []), "TZ=${TZ}", ...env].map((e) => `      - ${e}`).join("\n")}
${volumes.length ? `    volumes:\n${volumes.map((v) => `      - ${v}`).join("\n")}\n` : ""}`,
});
export const mediaField = (key, label, def) => ({ key, label, default: def, help: "Mounted into the app" });

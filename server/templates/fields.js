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
export const port = (def, label = "Web port") => ({ key: "WEB_PORT", label, default: String(def) });

// Single-container apps. ${WEB_PORT} is the host port; the container side is fixed.
// Options beyond the basics:
//   hostNet   share the host's network (no port mapping, no port field)
//   noPort    no web port at all (background services)
//   runAs     run as PUID:PGID so bind-mounted folders stay writable
//   command   overrides the image's command
//   service   extra raw lines for the service block (4-space indent)
export const simple = ({
  id, name, category, description, image, internal, volumes = [], env = [], extraFields = [], defaultPort,
  lsioUser = false, extra = "", icon = id, portLabel = "Web port", hostNet = false, noPort = false, runAs = false, command = "", service = "",
}) => {
  const noMapping = hostNet || noPort;
  const ports = noMapping ? (hostNet ? "    network_mode: host\n" : "") : `    ports:\n      - "\${WEB_PORT}:${internal}"\n${extra}`;
  const envLines = [...(lsioUser ? ["PUID=${PUID}", "PGID=${PGID}"] : []), "TZ=${TZ}", ...env];
  return {
    id, name, category, icon, description,
    fields: [...(noMapping ? [] : [port(defaultPort, portLabel)]), ...extraFields, ...(lsioUser || runAs ? lsio : []), ...common],
    compose: `services:
  ${id}:
    image: ${image}
    container_name: ${id}
    restart: unless-stopped
${runAs ? '    user: "${PUID}:${PGID}"\n' : ""}${command ? `    command: ${command}\n` : ""}${ports}${service}    environment:
${envLines.map((e) => `      - ${e}`).join("\n")}
${volumes.length ? `    volumes:\n${volumes.map((v) => `      - ${v}`).join("\n")}\n` : ""}`,
  };
};

// A password or key the app needs on first start. Required, hidden, with a Generate button.
export const secretField = (key, label, help = "Pick a strong password, or press Generate", generate = true) => ({
  key, label, default: "", secret: true, required: true, ...(generate ? { generate: true } : {}), help,
});
export const mediaField = (key, label, def) => ({ key, label, default: def, help: "Mounted into the app" });

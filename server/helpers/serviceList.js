import { pickWebPort } from "./ports.js";
import { WELL_KNOWN_PORTS } from "../config/constants.js";
import { docker, inferCategoryAndIcon } from "./dockerUtils.js";
import { getCustomServices } from "./storage.js";

// Builds the full service list (container-backed + pure custom), with every
// entry's real `hidden` flag, unfiltered. Route handlers below decide what
// to actually expose from this.
export async function buildAllServices(req) {
  const rawContainers = await docker.listContainers({ all: true });
  const customOverrides = getCustomServices();

  const hostHeader = req.headers.host || req.hostname;
  const clientHost = hostHeader.split(":")[0];

  const containerServices = rawContainers.map((container) => {
    const rawName = container.Names[0]
      ? container.Names[0].replace("/", "")
      : "unnamed";

    const cleanName = rawName.toLowerCase();
    const meta = inferCategoryAndIcon(rawName, container.Image || "");

    const stackName =
      container.Labels?.["com.docker.compose.project"] || "standalone";

    const custom =
      customOverrides.find(
        (c) => c.id === container.Id || c.containerName === rawName,
      ) || {};

    let detectedPort = null;

    const knownForName = Object.entries(WELL_KNOWN_PORTS).find(([key]) => cleanName.includes(key))?.[1];
    detectedPort = pickWebPort(container.Ports, {
      labelPort: container.Labels?.["homelab.port"],
      wellKnown: knownForName,
    });
    if (!detectedPort && Array.isArray(container.Ports)) {
      // Nothing published: fall back to the port the app listens on inside.
      const firstPrivate = container.Ports.find((p) => p.PrivatePort && !p.PublicPort && (p.Type || "tcp") === "tcp");
      if (firstPrivate) detectedPort = firstPrivate.PrivatePort;
    }

    if (!detectedPort) {
      for (const [key, knownPort] of Object.entries(WELL_KNOWN_PORTS)) {
        if (cleanName.includes(key)) {
          detectedPort = knownPort;
          break;
        }
      }
    }

    const isInternalBackend =
      cleanName.includes("cron") ||
      cleanName.includes("redis") ||
      cleanName.includes("postgres") ||
      cleanName.includes("db-") ||
      cleanName.includes("machine_learning") ||
      cleanName.includes("watchtower");

    let finalUrl = null;
    if (custom.url) {
      finalUrl = custom.url;
    } else if (detectedPort && !isInternalBackend) {
      const scheme = [443, 8443, 10443].includes(Number(detectedPort)) ? "https" : "http";
      finalUrl = `${scheme}://${clientHost}:${detectedPort}`;
    }

    return {
      id: container.Id,
      containerName: rawName,
      name: custom.name || rawName,
      stack: stackName,
      labels: container.Labels || {},
      status: container.State === "running" ? "online" : "offline",
      online: container.State === "running",
      state: container.State,
      category: custom.category || meta.category,
      icon: custom.icon || meta.icon,
      iconUrl: custom.iconUrl || meta.iconUrl,
      port: isInternalBackend ? null : detectedPort,
      url: finalUrl,
      image: container.Image,
      ports: container.Ports,
      isCustom: false,
      hidden: custom.hidden || false,
    };
  });

  const standaloneCustom = customOverrides
    .filter(
      (c) =>
        c.isCustom &&
        !containerServices.some(
          (cs) => cs.id === c.id || cs.containerName === c.containerName,
        ),
    )
    .map((c) => ({ ...c, hidden: c.hidden || false }));

  return [...containerServices, ...standaloneCustom];
}

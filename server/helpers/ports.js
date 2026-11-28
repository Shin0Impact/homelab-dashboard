// Choosing which published port a container's tile should open.
// Docker lists ports in no useful order, so "first one" picked BitTorrent's
// 6881 over the web UI on 8080. Rank instead.

// Ports that are never a web page: peer-to-peer, DNS, SSH, mail, databases,
// MQTT, RTSP/WebRTC streams, discovery protocols.
const NON_WEB = new Set([
  21, 22, 23, 25, 53, 67, 68, 110, 123, 143, 389, 465, 514, 554, 587, 993, 995,
  1194, 1883, 1900, 3306, 3478, 5353, 5432, 5671, 5672, 6379, 6881, 6882, 6883, 6969,
  8554, 8555, 8883, 11211, 27017, 41641, 51413, 51820,
]);

// Container-side ports that usually are the web UI.
const WEB_PRIVATE = [80, 8080, 443, 3000, 8000, 5000, 8096, 8123, 9000, 8888, 8443, 3001, 5001];

export function pickWebPort(ports, { labelPort, wellKnown } = {}) {
  const tcp = (Array.isArray(ports) ? ports : []).filter((p) => p.PublicPort > 0 && (p.Type || "tcp") === "tcp");
  if (!tcp.length) return null;

  // 1. An explicit choice always wins: label homelab.port=8080
  const wanted = Number(labelPort);
  if (wanted && tcp.some((p) => p.PublicPort === wanted)) return wanted;

  const usable = tcp.filter((p) => !NON_WEB.has(p.PublicPort) && !NON_WEB.has(p.PrivatePort));
  const pool = usable.length ? usable : tcp;

  // 2. The port we know this app uses (from its name)
  if (wellKnown) {
    const hit = pool.find((p) => p.PublicPort === wellKnown || p.PrivatePort === wellKnown);
    if (hit) return hit.PublicPort;
  }
  // 3. A container-side port that is typically a web UI
  for (const priv of WEB_PRIVATE) {
    const hit = pool.find((p) => p.PrivatePort === priv);
    if (hit) return hit.PublicPort;
  }
  // 4. Otherwise the lowest port number, so the result is stable between refreshes
  return Math.min(...pool.map((p) => p.PublicPort));
}

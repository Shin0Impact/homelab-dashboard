import { execAsync } from "./sysInfo.js";

// Turns `tailscale status --json` into something a page can list.
export function parseTailscale(status) {
  const dev = (p, isSelf = false) => ({
    name: (p.HostName || p.DNSName || "unknown").replace(/\.$/, ""),
    dns: (p.DNSName || "").replace(/\.$/, ""),
    ip: (p.TailscaleIPs || []).find((a) => !a.includes(":")) || p.TailscaleIPs?.[0] || "",
    os: p.OS || "",
    online: Boolean(p.Online),
    lastSeen: p.LastSeen && !p.LastSeen.startsWith("0001") ? Date.parse(p.LastSeen) : null,
    isSelf,
    usingAsExitNode: Boolean(p.ExitNode),
    canBeExitNode: Boolean(p.ExitNodeOption),
    tags: p.Tags || [],
    relay: p.Relay || "",
    direct: Boolean(p.CurAddr),
    user: p.UserID,
  });
  const peers = Object.values(status.Peer || {}).map((p) => dev(p));
  const self = status.Self ? dev({ ...status.Self, Online: status.BackendState === "Running" }, true) : null;
  const all = [...(self ? [self] : []), ...peers].sort((a, b) => Number(b.isSelf) - Number(a.isSelf) || Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
  const staleDays = 30;
  return {
    connected: status.BackendState === "Running",
    state: status.BackendState || "Unknown",
    tailnet: status.CurrentTailnet?.Name || "",
    magicDns: status.MagicDNSSuffix || "",
    health: status.Health || [],
    devices: all.map((d) => ({ ...d, stale: !d.online && !d.isSelf && d.lastSeen !== null && Date.now() - d.lastSeen > staleDays * 86400_000 })),
  };
}

export async function getTailscaleDevices() {
  try {
    const { stdout } = await execAsync("tailscale status --json");
    return parseTailscale(JSON.parse(stdout));
  } catch (err) {
    return { connected: false, state: "Unavailable", tailnet: "", magicDns: "", health: [], devices: [], error: "Could not talk to Tailscale. Is its socket mounted into the container?" };
  }
}

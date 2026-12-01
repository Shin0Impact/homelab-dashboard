import { docker } from "./dockerUtils.js";

// Images, volumes and networks for the Docker tabs. Every function takes the
// Docker client so tests can pass a fake one.

const BUILTIN_NETWORKS = new Set(["bridge", "host", "none"]);
const seconds = (n) => (Number.isFinite(n) ? n * 1000 : null);

export async function listImages(d = docker) {
  const df = await d.df();
  return (df.Images || [])
    .map((i) => {
      const tags = (i.RepoTags || []).filter((t) => t && t !== "<none>:<none>");
      return {
        id: i.Id,
        tags,
        dangling: tags.length === 0,
        sizeBytes: i.Size ?? 0,
        created: seconds(i.Created),
        inUse: (i.Containers ?? 0) > 0,
      };
    })
    .sort((a, b) => Number(a.inUse) - Number(b.inUse) || b.sizeBytes - a.sizeBytes);
}

export async function listVolumes(d = docker) {
  const [df, containers] = await Promise.all([d.df(), d.listContainers({ all: true })]);
  const users = new Map();
  for (const c of containers) {
    for (const m of c.Mounts || []) {
      if (m.Type !== "volume" || !m.Name) continue;
      if (!users.has(m.Name)) users.set(m.Name, []);
      users.get(m.Name).push((c.Names?.[0] || c.Id).replace(/^\//, ""));
    }
  }
  return (df.Volumes || [])
    .map((v) => {
      const usedBy = users.get(v.Name) || [];
      const size = v.UsageData?.Size;
      return {
        name: v.Name,
        driver: v.Driver,
        created: v.CreatedAt ? Date.parse(v.CreatedAt) || null : null,
        sizeBytes: Number.isFinite(size) && size >= 0 ? size : null,
        usedBy,
        inUse: usedBy.length > 0 || (v.UsageData?.RefCount ?? 0) > 0,
      };
    })
    .sort((a, b) => Number(a.inUse) - Number(b.inUse) || a.name.localeCompare(b.name));
}

export async function listNetworks(d = docker) {
  const [nets, containers] = await Promise.all([d.listNetworks(), d.listContainers({ all: true })]);
  const users = new Map();
  for (const c of containers) {
    for (const name of Object.keys(c.NetworkSettings?.Networks || {})) {
      if (!users.has(name)) users.set(name, []);
      users.get(name).push((c.Names?.[0] || c.Id).replace(/^\//, ""));
    }
  }
  return nets
    .map((n) => {
      const usedBy = users.get(n.Name) || [];
      return {
        id: n.Id,
        name: n.Name,
        driver: n.Driver,
        scope: n.Scope,
        builtin: BUILTIN_NETWORKS.has(n.Name),
        usedBy,
        inUse: usedBy.length > 0,
      };
    })
    .sort((a, b) => Number(a.builtin) - Number(b.builtin) || a.name.localeCompare(b.name));
}

// Removes only the volumes the caller listed, and only if nothing uses them now.
export async function removeUnusedVolumes(names, d = docker) {
  const current = new Map((await listVolumes(d)).map((v) => [v.name, v]));
  const removed = [];
  const skipped = [];
  for (const name of names) {
    const v = current.get(name);
    if (!v || v.inUse) { skipped.push(name); continue; }
    try { await d.getVolume(name).remove(); removed.push(name); } catch { skipped.push(name); }
  }
  return { removed, skipped };
}

export async function pruneImages(all, d = docker) {
  const r = await d.pruneImages({ filters: { dangling: { [all ? "false" : "true"]: true } } });
  return { removed: (r.ImagesDeleted || []).length, reclaimedBytes: r.SpaceReclaimed || 0 };
}

export async function pruneNetworks(d = docker) {
  const r = await d.pruneNetworks();
  return { removed: (r.NetworksDeleted || []).length };
}

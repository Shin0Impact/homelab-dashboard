import { docker } from "./dockerUtils.js";
import { SELF_STACK } from "../config/constants.js";
import { checkImage } from "./registry.js";

// Which stacks have newer images? Results are cached for 30 minutes because
// registries rate-limit anonymous checks.
const TTL = 30 * 60 * 1000;
let cache = { t: 0, data: null };
let inflight = null;

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) { const n = i++; out[n] = await fn(items[n]); }
  }));
  return out;
}

async function compute() {
  const containers = await docker.listContainers({ all: true });
  const imageCache = new Map();
  const digests = async (imageId) => {
    if (!imageCache.has(imageId)) {
      imageCache.set(imageId, docker.getImage(imageId).inspect().then((i) => i.RepoDigests || []).catch(() => []));
    }
    return imageCache.get(imageId);
  };

  const checks = new Map(); // "image" -> result, so shared images are checked once
  const jobs = [...new Set(containers.map((c) => c.Image))].filter((img) => !/^sha256:|^[0-9a-f]{12,64}$/.test(img));
  await pool(jobs, 4, async (img) => {
    const sample = containers.find((c) => c.Image === img);
    checks.set(img, await checkImage(img, await digests(sample.ImageID)));
  });

  const stacks = new Map();
  for (const c of containers) {
    const stack = c.Labels?.["com.docker.compose.project"] || "";
    if (!stack || stack === SELF_STACK) continue; // standalone containers can't be updated through compose; this app has its own flow
    const r = checks.get(c.Image) || { status: "unknown", reason: "Image has no tag" };
    const s = stacks.get(stack) || { name: stack, containers: [], hasUpdate: false };
    s.containers.push({ name: c.Names[0]?.replace(/^\//, "") || c.Id.slice(0, 12), image: c.Image, status: r.status, reason: r.reason });
    if (r.status === "update") s.hasUpdate = true;
    stacks.set(stack, s);
  }
  return { checkedAt: Date.now(), stacks: [...stacks.values()].sort((a, b) => Number(b.hasUpdate) - Number(a.hasUpdate) || a.name.localeCompare(b.name)) };
}

export async function getUpdateStatus(force = false) {
  if (!force && cache.data && Date.now() - cache.t < TTL) return cache.data;
  if (!inflight) {
    inflight = compute().then((d) => { cache = { t: Date.now(), data: d }; return d; }).finally(() => { inflight = null; });
  }
  return inflight;
}

export const invalidateUpdateCache = () => { cache = { t: 0, data: null }; };

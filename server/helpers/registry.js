// Checks whether a newer image exists for a tag, by comparing the digest the
// registry serves now with the digest(s) recorded for the local image.
// Works anonymously with Docker Hub, ghcr.io, lscr.io and most public registries.

export function parseImageRef(ref) {
  let name = String(ref).split("@")[0];
  let tag = "latest";
  const slash = name.lastIndexOf("/");
  const colon = name.lastIndexOf(":");
  if (colon > slash) { tag = name.slice(colon + 1); name = name.slice(0, colon); }
  const parts = name.split("/");
  let registry = "docker.io";
  if (parts.length > 1 && (parts[0].includes(".") || parts[0].includes(":") || parts[0] === "localhost")) registry = parts.shift();
  let repo = parts.join("/");
  if (registry === "docker.io" && !repo.includes("/")) repo = `library/${repo}`;
  return { registry, repo, tag, host: registry === "docker.io" ? "registry-1.docker.io" : registry };
}

export function parseChallenge(header) {
  if (!header || !/^bearer/i.test(header)) return null;
  const out = {};
  for (const [, k, v] of header.matchAll(/(\w+)="([^"]*)"/g)) out[k] = v;
  return out.realm ? out : null;
}

const ACCEPT = [
  "application/vnd.oci.image.index.v1+json",
  "application/vnd.docker.distribution.manifest.list.v2+json",
  "application/vnd.oci.image.manifest.v1+json",
  "application/vnd.docker.distribution.manifest.v2+json",
].join(", ");

async function timed(fetchImpl, url, opts, ms = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetchImpl(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

// Returns the digest the registry currently serves for this tag.
export async function remoteDigest(ref, fetchImpl = fetch) {
  const { host, repo, tag } = parseImageRef(ref);
  const url = `https://${host}/v2/${repo}/manifests/${tag}`;
  const go = (headers = {}) => timed(fetchImpl, url, { method: "HEAD", headers: { Accept: ACCEPT, ...headers }, redirect: "follow" });
  let res = await go();
  if (res.status === 401) {
    const ch = parseChallenge(res.headers.get("www-authenticate"));
    if (!ch) throw new Error("registry requires login");
    const q = new URLSearchParams({ ...(ch.service ? { service: ch.service } : {}), scope: ch.scope || `repository:${repo}:pull` });
    const tr = await timed(fetchImpl, `${ch.realm}?${q}`, {});
    if (!tr.ok) throw new Error("registry requires login");
    const { token, access_token } = await tr.json();
    res = await go({ Authorization: `Bearer ${token || access_token}` });
  }
  if (res.status === 404) throw new Error("image not found in registry");
  if (!res.ok) throw new Error(`registry answered ${res.status}`);
  const digest = res.headers.get("docker-content-digest");
  if (!digest) throw new Error("registry gave no digest");
  return digest;
}

// local: { repoDigests: ["repo@sha256:..."], hasLocalBuild: bool }
export async function checkImage(ref, localRepoDigests, fetchImpl = fetch) {
  // "image:tag@sha256:..." is pinned on purpose: pulling can never change it, so it would show an update forever.
  if (String(ref).includes("@sha256:")) return { status: "local", reason: "Pinned to a fixed version in the compose file" };
  const { registry, repo } = parseImageRef(ref);
  const mine = (localRepoDigests || [])
    .map((d) => d.split("@"))
    .filter(([r]) => parseImageRef(r).repo === repo && parseImageRef(r).registry === registry)
    .map(([, d]) => d);
  if (!mine.length) return { status: "local", reason: "Built on this machine or pulled by digest, nothing to compare" };
  try {
    const remote = await remoteDigest(ref, fetchImpl);
    return mine.includes(remote) ? { status: "current" } : { status: "update", remote };
  } catch (err) {
    return { status: "unknown", reason: err.name === "AbortError" ? "registry timed out" : err.message };
  }
}

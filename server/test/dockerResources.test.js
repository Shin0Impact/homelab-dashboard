import { test } from "node:test";
import assert from "node:assert/strict";
import { listImages, listVolumes, listNetworks, removeUnusedVolumes, pruneImages } from "../helpers/dockerResources.js";

const fake = (over = {}) => ({
  df: async () => ({
    Images: [
      { Id: "sha256:aaa", RepoTags: ["nginx:latest"], Size: 100, Created: 1700000000, Containers: 1 },
      { Id: "sha256:bbb", RepoTags: ["<none>:<none>"], Size: 500, Created: 1700000100, Containers: 0 },
    ],
    Volumes: [
      { Name: "db", Driver: "local", CreatedAt: "2024-01-01T00:00:00Z", UsageData: { Size: 10, RefCount: 1 } },
      { Name: "old", Driver: "local", UsageData: { Size: -1, RefCount: 0 } },
    ],
  }),
  listContainers: async () => [{ Names: ["/web"], Id: "c1", Mounts: [{ Type: "volume", Name: "db" }], NetworkSettings: { Networks: { appnet: {} } } }],
  listNetworks: async () => [
    { Id: "n1", Name: "bridge", Driver: "bridge", Scope: "local" },
    { Id: "n2", Name: "appnet", Driver: "bridge", Scope: "local" },
    { Id: "n3", Name: "empty", Driver: "bridge", Scope: "local" },
  ],
  ...over,
});

test("images: unused and dangling first, tags cleaned", async () => {
  const list = await listImages(fake());
  assert.deepEqual(list.map((i) => i.id), ["sha256:bbb", "sha256:aaa"]);
  assert.equal(list[0].dangling, true);
  assert.equal(list[1].inUse, true);
});

test("volumes: shows who uses them and hides unknown sizes", async () => {
  const list = await listVolumes(fake());
  assert.deepEqual(list.map((v) => v.name), ["old", "db"]);
  assert.equal(list[0].sizeBytes, null);
  assert.deepEqual(list[1].usedBy, ["web"]);
});

test("networks: built-in last-resort flags and users", async () => {
  const list = await listNetworks(fake());
  assert.equal(list.find((n) => n.name === "bridge").builtin, true);
  assert.equal(list.find((n) => n.name === "appnet").inUse, true);
  assert.equal(list.find((n) => n.name === "empty").inUse, false);
  assert.equal(list[list.length - 1].builtin, true);
});

test("removing unused volumes never touches one that is in use", async () => {
  const gone = [];
  const d = fake({ getVolume: (name) => ({ remove: async () => gone.push(name) }) });
  const r = await removeUnusedVolumes(["db", "old", "missing"], d);
  assert.deepEqual(gone, ["old"]);
  assert.deepEqual(r, { removed: ["old"], skipped: ["db", "missing"] });
});

test("prune images asks for dangling only unless told otherwise", async () => {
  const seen = [];
  const d = { pruneImages: async (o) => { seen.push(o.filters.dangling); return { ImagesDeleted: [{}, {}], SpaceReclaimed: 42 }; } };
  assert.deepEqual(await pruneImages(false, d), { removed: 2, reclaimedBytes: 42 });
  await pruneImages(true, d);
  assert.deepEqual(seen, [{ true: true }, { false: true }]);
});

import { describe as describeAudit } from "../helpers/audit.js";

test("docker removals show up in the activity log", () => {
  assert.equal(describeAudit("DELETE", "/api/docker/volumes/db", 200).text, "Removed volume: db");
  assert.equal(describeAudit("POST", "/api/docker/images/prune", 200, { all: true }).text, "Pruned all unused images");
  assert.equal(describeAudit("POST", "/api/docker/networks/prune", 500), null);
});

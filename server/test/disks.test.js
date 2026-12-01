import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMountinfo, parseBranches, parseSwaps, buildLayout } from "../helpers/diskLayout.js";
import { poolCommands, driveCommands } from "../../src/lib/poolCommands.js";

const MOUNTINFO = [
  "36 35 8:17 /srv/data /srv/data rw,relatime - ext4 /dev/sdb1 rw",
  "37 35 8:17 / /mnt/disk\\040b rw,relatime - ext4 /dev/sdb1 rw",
  "38 35 0:50 / /mnt/pool rw - fuse.mergerfs /mnt/disk1=RW:/mnt/disk2=NC rw",
  "39 35 0:30 / /proc rw - proc proc rw",
].join("\n");

test("mountinfo is parsed, including escaped spaces and the fs source", () => {
  const m = parseMountinfo(MOUNTINFO);
  assert.equal(m.length, 4);
  assert.equal(m[0].source, "/dev/sdb1");
  assert.equal(m[1].mountpoint, "/mnt/disk b");
  assert.equal(m[2].fsType, "fuse.mergerfs");
});

test("mergerfs branch lists lose their =RW/=NC modes", () => {
  assert.deepEqual(parseBranches("/mnt/a=RW:/mnt/b=NC:/mnt/c"), ["/mnt/a", "/mnt/b", "/mnt/c"]);
  assert.deepEqual(parseBranches("mergerfs"), []);
});

test("a bind-mounted folder is traced to its partition and its pool", () => {
  const blocks = [
    { name: "sda", majmin: "8:0", sizeBytes: 5e11, model: "SSD", kind: "SSD", removable: false, partitions: [] },
    { name: "sdb", majmin: "8:16", sizeBytes: 4e12, model: "WD", kind: "HDD", removable: false, partitions: [{ name: "sdb1", majmin: "8:17", sizeBytes: 4e12 }] },
  ];
  const usage = (p) => (p === "/srv/data" ? { totalBytes: 4e12, usedBytes: 1e12, freeBytes: 3e12, percent: 25 } : null);
  const out = buildLayout({ blocks, mounts: parseMountinfo(MOUNTINFO), usage });
  const sdb1 = out.drives[1].partitions[0];
  assert.equal(sdb1.fsType, "ext4");
  assert.deepEqual(sdb1.mounts, ["/srv/data", "/mnt/disk b"]);
  assert.equal(sdb1.usage.percent, 25);
  assert.equal(out.drives[0].partitions[0].mounts.length, 0); // whole disk, not shared with the container
  assert.equal(out.pools[0].branches.length, 2);
});

test("pool commands: valid input builds an fstab line", () => {
  const r = poolCommands({ branches: ["/mnt/disk1", "/mnt/disk2/"], poolPath: "/mnt/pool", policy: "ff", minFree: "100G" });
  assert.match(r.fstab, /^\/mnt\/disk1:\/mnt\/disk2 \/mnt\/pool fuse\.mergerfs .*category\.create=ff,minfreespace=100G/);
  assert.equal(r.steps.length, 5);
});

test("pool commands refuse anything that could add a second command", () => {
  for (const bad of ["/mnt/a; rm -rf /", "/mnt/a b", "/mnt/a'x", "/mnt/$(id)", "mnt/a", "/mnt/a:b"]) {
    assert.ok(poolCommands({ branches: [bad, "/mnt/ok"], poolPath: "/mnt/pool" }).error, bad);
  }
  assert.ok(poolCommands({ branches: ["/mnt/a", "/mnt/b"], poolPath: "/mnt/pool'; id" }).error);
  assert.ok(poolCommands({ branches: ["/mnt/a", "/mnt/b"], poolPath: "/mnt/pool", minFree: "5G; id" }).error);
  assert.ok(poolCommands({ branches: ["/mnt/a", "/mnt/b"], poolPath: "/mnt/pool", policy: "constructor" }).error);
  assert.ok(poolCommands({ branches: ["/mnt/a"], poolPath: "/mnt/pool" }).error, "needs two");
  assert.ok(poolCommands({ branches: ["/mnt/a", "/mnt/b"], poolPath: "/mnt/a/pool" }).error, "pool inside a disk");
});

test("drive commands pick the right partition name and refuse odd input", () => {
  assert.match(driveCommands({ device: "/dev/sdb", label: "disk2", mountPath: "/mnt/disk2" }).steps[2].command, /mkfs\.ext4 -L disk2 \/dev\/sdb1$/);
  assert.match(driveCommands({ device: "/dev/nvme1n1", label: "fast", mountPath: "/mnt/fast" }).steps[2].command, /\/dev\/nvme1n1p1$/);
  assert.ok(driveCommands({ device: "/dev/sdb1", label: "x", mountPath: "/mnt/x" }).error, "partition, not drive");
  assert.ok(driveCommands({ device: "/dev/sdb", label: "a b", mountPath: "/mnt/x" }).error);
  assert.ok(driveCommands({ device: "/dev/sdb; id", label: "x", mountPath: "/mnt/x" }).error);
  assert.ok(driveCommands({ device: "/dev/sdb", label: "x", mountPath: "/mnt/x y" }).error);
  assert.match(driveCommands({ device: "/dev/sdb", label: "x", mountPath: "/mnt/x" }).warning, /erases everything/);
});

test("swap shows its usage and an extended-partition stub is hidden", () => {
  const blocks = [{ name: "sdb", model: "x", kind: "SSD", sizeBytes: 1e12, removable: false, partitions: [
    { name: "sdb1", majmin: "8:17", sizeBytes: 9e11 },
    { name: "sdb2", majmin: "8:18", sizeBytes: 1024 },
    { name: "sdb5", majmin: "8:21", sizeBytes: 8e9 },
  ] }];
  const swaps = parseSwaps("Filename\tType\tSize\tUsed\tPriority\n/dev/sdb5 partition 7812092 781209 -2\n");
  const out = buildLayout({ blocks, mounts: [], usage: () => null, swaps });
  const parts = out.drives[0].partitions;
  assert.deepEqual(parts.map((p) => p.name), ["sdb1", "sdb5"]);
  assert.equal(parts[1].fsType, "swap");
  assert.equal(parts[1].usage.percent, 10);
});

import { diffDisks } from "../helpers/smart.js";

test("weekly disk check reports only what got worse", () => {
  const disk = { device: "/dev/sdb", serialTail: "0039", model: "SSD 1TB", status: "warning", reallocated: 10, pending: 10, uncorrectable: 17 };
  const key = "/dev/sdb:0039";
  // First ever check: report what is already wrong.
  assert.equal(diffDisks(null, [disk]).length, 3);
  // Same numbers as last time: nothing to say.
  assert.deepEqual(diffDisks({ [key]: { reallocated: 10, pending: 10, uncorrectable: 17 } }, [disk]), []);
  // One counter went up.
  const worse = diffDisks({ [key]: { reallocated: 10, pending: 10, uncorrectable: 12 } }, [disk]);
  assert.equal(worse.length, 1);
  assert.match(worse[0], /from 12 to 17/);
  // A failing drive is always reported.
  assert.equal(diffDisks({ [key]: { reallocated: 10, pending: 10, uncorrectable: 17 } }, [{ ...disk, status: "failing" }]).length, 1);
});

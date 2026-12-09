import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFstab, evaluate, hostfsLive } from "../helpers/mountWatch.js";

const FSTAB = `# comment
UUID=aaa / ext4 defaults 0 1
UUID=bbb /boot/efi vfat umask=0077 0 1
UUID=ccc /mnt/4TB1 ext4 defaults,nofail 0 2
UUID=ddd none swap sw 0 0
UUID=eee /mnt/usb ext4 noauto 0 0
/data /srv/data none bind 0 0
`;

test("fstab: real mounts only, never root, swap, noauto or bind", () => {
  assert.deepEqual(parseFstab(FSTAB), ["/boot/efi", "/mnt/4TB1"]);
});

test("nothing wrong when every drive is mounted", () => {
  const r = evaluate({ mountpoints: ["/mnt/4TB1"], mounted: new Set(["/mnt/4TB1"]), binds: [{ container: "frigate", source: "/mnt/4TB1/frigate", dest: "/media/frigate" }] });
  assert.deepEqual(r.problems, []);
  assert.equal(r.frigate.onDrive, true);
});

test("the Frigate case: drive not mounted, container writing to the system disk", () => {
  const r = evaluate({ mountpoints: ["/mnt/4TB1"], mounted: new Set(), binds: [{ container: "frigate", source: "/mnt/4TB1/frigate", dest: "/media/frigate" }, { container: "other", source: "/opt/x", dest: "/x" }] });
  assert.equal(r.problems.length, 2);
  assert.match(r.problems[1], /Frigate is recording to the system disk instead of \/mnt\/4TB1/);
  assert.equal(r.frigate.onSystemDisk, true);
  assert.deepEqual(r.writers.map((w) => w.container), ["frigate"]);
});

test("a path that only shares a prefix is not on the drive", () => {
  const r = evaluate({ mountpoints: ["/mnt/4TB1"], mounted: new Set(), binds: [{ container: "a", source: "/mnt/4TB10/x", dest: "/x" }] });
  assert.deepEqual(r.writers, []);
});

test("live view needs mount propagation", () => {
  assert.equal(hostfsLive("1 2 8:1 / /hostfs ro,relatime master:1 - ext4 /dev/sda1 rw", "/hostfs"), true);
  assert.equal(hostfsLive("1 2 8:1 / /hostfs ro,relatime - ext4 /dev/sda1 rw", "/hostfs"), false);
});

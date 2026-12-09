import { test } from "node:test";
import assert from "node:assert/strict";
import { canRemount, cleanConfig, MOUNT_RE } from "../helpers/hostRemount.js";

const drives = [{ mountpoint: "/mnt/4TB1", mounted: false }, { mountpoint: "/mnt/usb", mounted: true }];

test("only an unmounted fstab drive can be remounted", () => {
  assert.equal(canRemount(drives, "/mnt/4TB1"), true);
  assert.equal(canRemount(drives, "/mnt/usb"), false);
  assert.equal(canRemount(drives, "/mnt/other"), false);
});

test("anything that is not a plain path is refused before it reaches the server", () => {
  for (const bad of ["", "mnt/4TB1", "/mnt/4TB1; reboot", "/mnt/$(id)", "/mnt/a b", "/mnt/../etc", undefined]) {
    assert.equal(canRemount([{ mountpoint: bad, mounted: false }], bad), false, String(bad));
  }
  assert.equal(MOUNT_RE.test("/mnt/4TB1"), true);
});

test("config needs a host, a valid port and a user name", () => {
  assert.deepEqual(cleanConfig({ host: "10.0.0.224", port: "", username: "homelab-fix" }).value, { host: "10.0.0.224", port: 22, username: "homelab-fix" });
  assert.ok(cleanConfig({ host: "", username: "x" }).error);
  assert.ok(cleanConfig({ host: "h", port: 70000, username: "x" }).error);
  assert.ok(cleanConfig({ host: "h", username: "bad user" }).error);
});

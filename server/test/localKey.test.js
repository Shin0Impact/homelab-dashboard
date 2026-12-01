import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { installLocalKey, hostfsMount } from "../helpers/localKey.js";

const KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAItestkeytestkeytestkeytestkeytestkeytestkey homelab-os";

function fakeHost() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hf-"));
  fs.mkdirSync(path.join(root, "etc"));
  fs.mkdirSync(path.join(root, "home/bob"), { recursive: true });
  fs.writeFileSync(path.join(root, "etc/passwd"), "root:x:0:0:root:/root:/bin/bash\nbob:x:1000:1000:Bob:/home/bob:/bin/bash\n");
  return root;
}

test("adds the key to an account once, with private permissions", () => {
  const root = fakeHost();
  assert.equal(hostfsMount(root), "rw");
  assert.ok(installLocalKey("bob", KEY, { root, chown: false }).value.ok);
  assert.ok(installLocalKey("bob", KEY, { root, chown: false }).value.ok);
  const file = path.join(root, "home/bob/.ssh/authorized_keys");
  assert.equal(fs.readFileSync(file, "utf8"), KEY + "\n");
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
});

test("keeps keys already there and adds a missing newline", () => {
  const root = fakeHost();
  fs.mkdirSync(path.join(root, "home/bob/.ssh"));
  fs.writeFileSync(path.join(root, "home/bob/.ssh/authorized_keys"), "ssh-rsa AAAAold me@pc");
  installLocalKey("bob", KEY, { root, chown: false });
  assert.equal(fs.readFileSync(path.join(root, "home/bob/.ssh/authorized_keys"), "utf8"), "ssh-rsa AAAAold me@pc\n" + KEY + "\n");
});

test("refuses unknown accounts, bad names, bad keys and links", () => {
  const root = fakeHost();
  assert.ok(installLocalKey("nobody", KEY, { root, chown: false }).error);
  assert.ok(installLocalKey("../etc", KEY, { root, chown: false }).error);
  assert.ok(installLocalKey("bob", "not a key", { root, chown: false }).error);
  fs.symlinkSync("/tmp", path.join(root, "home/bob/.ssh"));
  assert.match(installLocalKey("bob", KEY, { root, chown: false }).error, /link/);
});

test("a home folder that links outside the drive is refused", () => {
  const root = fakeHost();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "out-"));
  fs.rmSync(path.join(root, "home/bob"), { recursive: true });
  fs.symlinkSync(outside, path.join(root, "home/bob"));
  assert.match(installLocalKey("bob", KEY, { root, chown: false }).error, /outside/);
  assert.equal(fs.readdirSync(outside).length, 0);
});

test("reports no mount", () => {
  assert.equal(hostfsMount("/definitely/not/here"), null);
});

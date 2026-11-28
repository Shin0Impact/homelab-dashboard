import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { boot } from "./boot.js";

let S, root;
before(async () => {
  S = await boot();
  root = path.join(S.tmp, "root");
  fs.mkdirSync(path.join(root, "app/cache"), { recursive: true });
  fs.mkdirSync(path.join(root, "app/recordings"), { recursive: true });
  fs.writeFileSync(path.join(root, "app/config.json"), "{}");
  fs.writeFileSync(path.join(root, "app/cache/big.bin"), "x".repeat(1000));
  fs.writeFileSync(path.join(root, "app/recordings/cam.mp4"), "video");
});
after(() => S?.stop());

const wait = async (cond) => { for (let i = 0; i < 60; i++) { const s = await (await S.call("/backups")).json(); if (cond(s)) return s; await new Promise((r) => setTimeout(r, 250)); } throw new Error("timeout"); };

test("rejects folders outside the allowed drives and bad destinations", async () => {
  assert.equal((await S.put("/backups/config", { sources: ["/etc"], dest: path.join(root, "bk") })).status, 400);
  assert.equal((await S.put("/backups/config", { sources: [path.join(root, "app")], dest: "/etc/backups" })).status, 400);
  assert.equal((await S.put("/backups/config", { sources: [], dest: path.join(root, "bk") })).status, 400);
});

test("backs up configs, skips media/cache, and keeps only N copies", async () => {
  const cfg = { sources: [path.join(root, "app")], dest: path.join(root, "bk"), keep: 2, excludes: ["*/cache/*", "*/recordings/*"] };
  assert.equal((await S.put("/backups/config", cfg)).status, 200);
  for (let i = 0; i < 3; i++) {
    assert.equal((await S.post("/backups/run", {})).status, 202);
    await wait((s) => !s.running && s.last?.ok);
    await new Promise((r) => setTimeout(r, 1100)); // distinct timestamps
  }
  const s = await wait((x) => !x.running);
  assert.equal(s.files.length, 2, "old backups are pruned");
  const list = execFileSync("tar", ["-tzf", path.join(cfg.dest, s.files[0].name)]).toString();
  assert.match(list, /config\.json/);
  assert.doesNotMatch(list, /big\.bin/);
  assert.doesNotMatch(list, /cam\.mp4/);
});

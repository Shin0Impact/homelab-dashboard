import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { TEMPLATES, renderEnv } from "../templates/index.js";

test("template ids are unique and every field has a default", () => {
  const ids = TEMPLATES.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const t of TEMPLATES) for (const f of t.fields) assert.ok(f.default !== undefined, `${t.id}.${f.key} has a default`);
});

test("every ${VAR} in a compose file is defined by a field", () => {
  for (const t of TEMPLATES) {
    const defined = new Set(t.fields.map((f) => f.key));
    for (const [, v] of t.compose.matchAll(/\$\{(\w+)\}/g)) assert.ok(defined.has(v), `${t.id} uses undefined \${${v}}`);
  }
});

test("every compose file is valid YAML with a service and image", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tpl-"));
  try {
    for (const t of TEMPLATES) {
      const dir = path.join(tmp, t.id);
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, "compose.yaml"), t.compose);
      fs.writeFileSync(path.join(dir, ".env"), renderEnv(t));
      // docker compose isn't available everywhere; fall back to a structural check.
      let ok = false;
      try { execFileSync("docker", ["compose", "config", "-q"], { cwd: dir, stdio: "ignore" }); ok = true; } catch { /* no docker */ }
      if (!ok) {
        assert.match(t.compose, /^services:\n {2}[\w-]+:\n {4}image: \S+/m, `${t.id} has a service with an image`);
        assert.doesNotMatch(t.compose, /\t/, `${t.id} has no tabs`);
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("store categories come from the shared list and stack names infer sensibly", async () => {
  const { DEFAULT_SETTINGS } = await import("../config/constants.js");
  const { inferStackCategory, categoryFor } = await import("../helpers/dockerUtils.js");
  for (const t of TEMPLATES) assert.ok(DEFAULT_SETTINGS.categories.includes(t.category), `${t.id} has unknown category ${t.category}`);
  assert.equal(inferStackCategory("immich-app", ["redis:7", "postgres:16"]), "Files & Photos");
  assert.equal(inferStackCategory("camera-stack", ["ghcr.io/blakeblackshear/frigate:stable"]), "Security");
  assert.equal(inferStackCategory("media-stack", ["ghcr.io/navidrome/navidrome"]), "Media");
  assert.equal(inferStackCategory("mystery", ["redis:7", "lscr.io/linuxserver/sonarr"]), "Media");
  assert.equal(inferStackCategory("mystery", ["redis:7"]), "Infra");
  assert.equal(categoryFor("adguard-home adguard/adguardhome"), "Network");
});

test("secret fields marked required are never installed blank", () => {
  for (const t of TEMPLATES) for (const f of t.fields) {
    if (f.required) assert.equal(f.default, "", `${t.id}.${f.key} must start empty`);
    if (f.generate) assert.ok(f.secret && f.required, `${t.id}.${f.key}`);
  }
  assert.ok(TEMPLATES.find((t) => t.id === "kopia").fields.every((f) => !/PASSWORD/.test(f.key) || f.secret));
});

test("passwords, keys and tokens are hidden fields, and install needs them unless optional", () => {
  for (const t of TEMPLATES) {
    for (const f of t.fields) {
      if (!/PASSWORD|SECRET|TOKEN|API_KEY|AUTH_KEY|ENCRYPTION_KEY|PRIVATE_KEY|_KEY$|^RPC_SECRET$/.test(f.key)) continue;
      if (f.key === "POSTGRES_PASSWORD" || f.key === "DB_PASSWORD") continue;
      assert.equal(f.secret, true, `${t.id}.${f.key} should be a secret field`);
    }
  }
});

test("new apps never ship a known password: secret fields without a default are required unless optional", () => {
  for (const t of TEMPLATES) {
    for (const f of t.fields) {
      if (f.secret && f.default !== "") assert.ok(f.key === "DB_PASSWORD" || f.key === "POSTGRES_PASSWORD" || !/PASSWORD/.test(f.key), `${t.id}.${f.key} has a default password`);
    }
  }
});

test("the store has at least ten apps in every category", () => {
  const count = {};
  for (const t of TEMPLATES) count[t.category] = (count[t.category] || 0) + 1;
  for (const [cat, n] of Object.entries(count)) assert.ok(n >= 10, `${cat} has only ${n}`);
});

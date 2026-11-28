import { test } from "node:test";
import assert from "node:assert/strict";
import { dockerRunToCompose, tokenize } from "../../src/lib/dockerRun.js";

test("tokenizer handles quotes and line continuations", () => {
  assert.deepEqual(tokenize(`docker run -e "A=b c" \\\n  --name 'x y' img`), ["docker", "run", "-e", "A=b c", "--name", "x y", "img"]);
});

test("converts a typical command", () => {
  const { yaml, name, warnings } = dockerRunToCompose(
    `docker run -d --name=jellyfin --restart unless-stopped -p 8096:8096 -v /opt/appdata/jellyfin:/config -v /mnt/4TB1/media:/media:ro -e TZ=Asia/Jerusalem --device /dev/dri:/dev/dri jellyfin/jellyfin:latest`,
  );
  assert.equal(name, "jellyfin");
  assert.equal(warnings.length, 0);
  assert.match(yaml, /image: jellyfin\/jellyfin:latest/);
  assert.match(yaml, /container_name: jellyfin/);
  assert.match(yaml, /restart: unless-stopped/);
  assert.match(yaml, /- "8096:8096"/);
  assert.match(yaml, /- \/mnt\/4TB1\/media:\/media:ro/);
  assert.match(yaml, /- TZ=Asia\/Jerusalem/);
  assert.match(yaml, /devices:\n\s+- \/dev\/dri:\/dev\/dri/);
});

test("glued short flags, command args and host networking", () => {
  const { yaml, warnings } = dockerRunToCompose(`docker run --network host -p8080:80 -eFOO=1 alpine sleep 100`);
  assert.match(yaml, /network_mode: host/);
  assert.doesNotMatch(yaml, /ports:/);
  assert.equal(warnings.length, 1);
  assert.match(yaml, /- FOO=1/);
  assert.match(yaml, /command:\n\s+- sleep\n\s+- "100"/);
});

test("rejects things that are not docker run", () => {
  assert.throws(() => dockerRunToCompose("ls -la"), /docker run/);
  assert.throws(() => dockerRunToCompose("docker run -d"), /image/);
});

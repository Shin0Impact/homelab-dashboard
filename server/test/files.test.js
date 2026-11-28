// Integration test: boots the real server against a temp data dir and drives
// the file routes over HTTP. Run with: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = 39100 + Math.floor(Math.random() * 500);
const base = `http://127.0.0.1:${PORT}/api`;
let proc, token, tmp;

const call = (p, opts = {}) =>
  fetch(base + p, { ...opts, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(opts.headers || {}) } });
const post = (p, body) => call(p, { method: "POST", body: JSON.stringify(body) });

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hl-"));
  fs.mkdirSync(path.join(tmp, "root/sub"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "root/a.txt"), "hello");
  fs.writeFileSync(path.join(tmp, "root/sub/b.txt"), "bee");
  fs.writeFileSync(path.join(tmp, "root/x.html"), "<script>1</script>");
  // Fresh copy of the server so tests never touch real data.
  const copy = path.join(tmp, "srv");
  fs.cpSync(path.resolve(here, ".."), copy, { recursive: true, filter: (s) => !/[\\/](data|node_modules)([\\/]|$)/.test(s) && !/[\\/]test([\\/]|$)/.test(s) });
  fs.symlinkSync(path.resolve(here, "../node_modules"), path.join(copy, "node_modules"), "junction");
  proc = spawn(process.execPath, ["index.js"], {
    cwd: copy,
    env: { ...process.env, PORT, FILE_ROOTS: `${path.join(tmp, "root")}=Test`, STACKS_DIR: path.join(tmp, "stacks"), JWT_SECRET: "test-secret-test-secret-test-secret" },
    stdio: "ignore",
  });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + "/setup-status")).ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  const reg = await fetch(base + "/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "tester", password: "Passw0rd!long-enough" }) });
  token = (await reg.json()).token;
  assert.ok(token, "got an admin token");
});

after(() => { proc?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

test("rejects path traversal", async () => {
  const r = await call(`/files/list?root=0&path=${encodeURIComponent("/../../etc")}`);
  assert.ok([403, 404].includes(r.status));
});

test("copy and move a file, refuse overwrite and self-nesting", async () => {
  assert.equal((await post("/files/copy", { root: 0, path: "/a.txt", dest: "/sub" })).status, 201);
  assert.equal(fs.readFileSync(path.join(tmp, "root/sub/a.txt"), "utf8"), "hello");
  assert.equal((await post("/files/copy", { root: 0, path: "/a.txt", dest: "/sub" })).status, 409);
  assert.equal((await post("/files/move", { root: 0, path: "/sub/a.txt", dest: "/" })).status, 409);
  assert.equal((await post("/files/move", { root: 0, path: "/sub", dest: "/sub" })).status, 400);
  fs.rmSync(path.join(tmp, "root/sub/a.txt"));
  assert.equal((await post("/files/move", { root: 0, path: "/sub/b.txt", dest: "/" })).status, 200);
  assert.ok(fs.existsSync(path.join(tmp, "root/b.txt")));
});

test("text edit round trip with stale-write protection", async () => {
  const got = await (await call("/files/text?root=0&path=/a.txt")).json();
  assert.equal(got.content, "hello");
  const put = (body) => call("/files/text", { method: "PUT", body: JSON.stringify({ root: 0, path: "/a.txt", ...body }) });
  assert.equal((await put({ content: "hi", mtime: got.mtime })).status, 200);
  assert.equal(fs.readFileSync(path.join(tmp, "root/a.txt"), "utf8"), "hi");
  assert.equal((await put({ content: "stale", mtime: got.mtime - 5000 })).status, 409);
});

test("zip download of a folder via ticket", async () => {
  const { ticket } = await (await post("/files/zip-ticket", { root: 0, path: "/sub" })).json();
  const r = await fetch(`${base}/files/zip?ticket=${ticket}`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "application/zip");
  const buf = Buffer.from(await r.arrayBuffer());
  assert.equal(buf.subarray(0, 2).toString(), "PK");
  assert.equal((await fetch(`${base}/files/zip?ticket=${ticket}`)).status, 401, "ticket is single use");
});

test("html is never previewed inline", async () => {
  assert.equal((await post("/files/media-ticket", { root: 0, path: "/x.html" })).status, 200); // served as text/plain
  const { ticket } = await (await post("/files/media-ticket", { root: 0, path: "/x.html" })).json();
  const r = await fetch(`${base}/files/media?ticket=${ticket}`);
  assert.match(r.headers.get("content-type"), /text\/plain/);
});

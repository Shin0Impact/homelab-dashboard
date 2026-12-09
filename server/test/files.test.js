// Integration test: boots the real server against a temp data dir and drives
// the file routes over HTTP. Run with: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { boot } from "./boot.js";

let S, base, call, post, tmp;

before(async () => {
  S = await boot();
  ({ base, call, post, tmp } = S);
  fs.writeFileSync(path.join(tmp, "root/a.txt"), "hello");
  fs.writeFileSync(path.join(tmp, "root/sub/b.txt"), "bee");
  fs.writeFileSync(path.join(tmp, "root/x.html"), "<script>1</script>");
});

after(() => S?.stop());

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

test("create makes missing folders on the way, for files and folders", async () => {
  const r = await post("/files/create", { root: 0, path: "/new/deep/notes.txt", type: "file" });
  assert.equal(r.status, 201);
  assert.ok(fs.existsSync(path.join(tmp, "root/new/deep/notes.txt")));
  assert.equal((await post("/files/create", { root: 0, path: "/new/deep/notes.txt", type: "file" })).status, 409);
  assert.equal((await post("/files/create", { root: 0, path: "/more/a/b/", type: "folder" })).status, 201);
  assert.ok(fs.statSync(path.join(tmp, "root/more/a/b")).isDirectory());
  assert.equal((await post("/files/create", { root: 0, path: "/new/deep/notes.txt/x", type: "file" })).status, 409);
});

test("create refuses to leave the root", async () => {
  for (const p of ["/../escape.txt", "/a/../../escape.txt", "/x/./y"]) {
    assert.equal((await post("/files/create", { root: 0, path: p, type: "file" })).status, 400, p);
  }
  fs.symlinkSync("/tmp", path.join(tmp, "root/link"));
  assert.equal((await post("/files/create", { root: 0, path: "/link/evil.txt", type: "file" })).status, 403);
  assert.ok(!fs.existsSync("/tmp/evil.txt"));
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

test("trash can be inspected and emptied, and only the trash is touched", async () => {
  fs.writeFileSync(path.join(tmp, "root/gone.txt"), "12345");
  assert.equal((await post("/files/delete", { root: 0, path: "/gone.txt" })).status, 200);
  const info = await (await call("/files/trash?root=0")).json();
  assert.ok(info.items >= 1 && info.bytes >= 5);
  const keep = path.join(tmp, "root/a.txt");
  const r = await post("/files/empty-trash", { root: 0 });
  assert.equal(r.status, 200);
  assert.ok((await r.json()).removed >= 1);
  assert.deepEqual(fs.readdirSync(path.join(tmp, "root/.trash")), []);
  assert.ok(fs.existsSync(keep) || fs.existsSync(path.join(tmp, "root/b.txt")));
  assert.equal((await post("/files/empty-trash", { root: 0 })).status, 200);
  assert.equal((await post("/files/empty-trash", { root: 9 })).status, 400);
});

test("System drive is read-only until the Settings switch is on", async () => {
  const sys = await boot({ HOSTFS_PATH: path.join(tmp, "root") });
  try {
    const roots = await (await sys.call("/files/roots")).json();
    const i = roots.findIndex((r) => r.system);
    assert.ok(i >= 0);
    assert.equal((await sys.call(`/files/list?root=${i}&path=/`)).status, 200);
    assert.equal((await sys.post("/files/mkdir", { root: i, path: "/", name: "nope" })).status, 403);
    assert.equal((await sys.put("/settings", { features: { hostfsWrite: true } })).status, 200);
    assert.equal((await sys.post("/files/mkdir", { root: i, path: "/", name: "ok" })).status, 201);
    assert.equal((await sys.put("/settings", { features: { hostfs: false } })).status, 200);
    assert.equal((await sys.call(`/files/list?root=${i}&path=/`)).status, 403);
  } finally {
    sys.stop();
  }
});

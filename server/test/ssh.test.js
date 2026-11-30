import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ssh2 from "ssh2";
import { execFile } from "node:child_process";
import { validateTarget, saveHosts, listHosts, checkHostKey, forgetHostKey, fingerprint, openSession, serverKey, serverKeyStatus, installServerKey, generateServerKey, removeServerKey } from "../helpers/sshSession.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ssh-"));

test("targets are validated and saved hosts never hold a secret", () => {
  assert.ok(validateTarget({ host: "a b", username: "x" }).error);
  assert.ok(validateTarget({ host: "host;rm", username: "x" }).error);
  assert.ok(validateTarget({ host: "10.0.0.1", port: 70000, username: "x" }).error);
  assert.ok(validateTarget({ host: "h", username: "-oProxyCommand=x" }).error);
  assert.deepEqual(validateTarget({ host: "server.lan", username: "me" }).value, { host: "server.lan", port: 22, username: "me" });
  const f = path.join(tmp(), "h.json");
  const r = saveHosts([{ name: "box", host: "h1", username: "u", password: "SECRET", privateKey: "KEY", authType: "key" }], f);
  assert.deepEqual(r.value, [{ name: "box", host: "h1", port: 22, username: "u", authType: "key" }]);
  assert.ok(!fs.readFileSync(f, "utf-8").includes("SECRET"));
  assert.equal(listHosts(f).length, 1);
});

test("host keys: first use is remembered, a different key is refused, forgetting resets", () => {
  const f = path.join(tmp(), "k.json");
  assert.equal(checkHostKey("h:22", "SHA256:aaa", f), "first");
  assert.equal(checkHostKey("h:22", "SHA256:aaa", f), "match");
  assert.equal(checkHostKey("h:22", "SHA256:bbb", f), "changed");
  forgetHostKey("h:22", f);
  assert.equal(checkHostKey("h:22", "SHA256:bbb", f), "first");
  assert.equal(fingerprint("00ff"), "SHA256:AP8");
});

function fakeServer() {
  const { private: hostKey } = ssh2.utils.generateKeyPairSync("ed25519");
  const srv = new ssh2.Server({ hostKeys: [hostKey] }, (client) => {
    client.on("authentication", (ctx) => (ctx.method === "password" && ctx.username === "me" && ctx.password === "pw" ? ctx.accept() : ctx.reject(["password"])));
    client.on("ready", () => client.on("session", (accept) => {
      const session = accept();
      session.on("pty", (acc) => acc && acc());
      session.on("shell", (acc) => { const s = acc(); s.write("welcome\r\n"); s.on("data", (d) => s.write(`echo:${d}`)); });
    }));
    client.on("error", () => {});
  });
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({ srv, port: srv.address().port })));
}

const run = (opts, knownFile) => new Promise((resolve) => {
  let out = "";
  const states = [];
  const s = openSession(opts, {
    data: (d) => { out += d; },
    status: (state, message) => {
      states.push([state, message]);
      if (state === "ready") { s.write("hi"); setTimeout(() => { s.close(); resolve({ states, out }); }, 250); }
      else resolve({ states, out });
    },
  }, { knownFile });
});

test("a real SSH session: login, shell output, input echo, wrong password, key change", async () => {
  const { srv, port } = await fakeServer();
  const known = path.join(tmp(), "known.json");
  try {
    const ok = await run({ host: "127.0.0.1", port, username: "me", password: "pw" }, known);
    assert.equal(ok.states[0][0], "ready");
    assert.match(ok.out, /First connection/);
    assert.match(ok.out, /welcome/);
    assert.match(ok.out, /echo:hi/);

    const bad = await run({ host: "127.0.0.1", port, username: "me", password: "nope" }, known);
    assert.equal(bad.states[0][0], "error");
    assert.match(bad.states[0][1], /Login refused/);

    fs.writeFileSync(known, JSON.stringify({ [`127.0.0.1:${port}`]: "SHA256:other" }));
    const changed = await run({ host: "127.0.0.1", port, username: "me", password: "pw" }, known);
    assert.equal(changed.states[0][0], "changed");
  } finally {
    srv.close();
  }
  const refused = await run({ host: "127.0.0.1", port: 1, username: "me", password: "pw" }, known);
  assert.match(refused.states[0][1], /Nothing is listening/);
  const nothing = await run({ host: "127.0.0.1", port: 22, username: "me" }, known);
  assert.match(nothing.states[0][1], /password or paste/);
});

test("the server key comes from a file or the environment and is optional", () => {
  const old = { f: process.env.SSH_KEY_FILE, k: process.env.SSH_PRIVATE_KEY };
  try {
    delete process.env.SSH_KEY_FILE; delete process.env.SSH_PRIVATE_KEY;
    assert.equal(serverKey(), null);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "k-")), "key");
    fs.writeFileSync(file, "KEYDATA\n");
    process.env.SSH_KEY_FILE = file;
    assert.equal(serverKey().privateKey.trim(), "KEYDATA");
    delete process.env.SSH_KEY_FILE;
    process.env.SSH_PRIVATE_KEY = "A\\nB";
    assert.equal(serverKey().privateKey, "A\nB");
  } finally {
    old.f === undefined ? delete process.env.SSH_KEY_FILE : (process.env.SSH_KEY_FILE = old.f);
    old.k === undefined ? delete process.env.SSH_PRIVATE_KEY : (process.env.SSH_PRIVATE_KEY = old.k);
  }
});

test("the app can create, report and remove its own server key", () => {
  const old = { f: process.env.SSH_KEY_FILE, k: process.env.SSH_PRIVATE_KEY };
  delete process.env.SSH_KEY_FILE; delete process.env.SSH_PRIVATE_KEY;
  try {
    const file = path.join(tmp(), "ssh_server_key");
    assert.equal(serverKeyStatus(file).configured, false);
    const r = generateServerKey(file);
    assert.match(r.value.publicKey, /^ssh-ed25519 [A-Za-z0-9+/=]+ homelab-os$/);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(serverKey(file).source, "app");
    assert.ok(serverKey(file).privateKey.includes("PRIVATE KEY"));
    removeServerKey(file);
    assert.equal(serverKeyStatus(file).configured, false);
    process.env.SSH_PRIVATE_KEY = "x";
    assert.ok(generateServerKey(file).error);
  } finally {
    old.f === undefined ? delete process.env.SSH_KEY_FILE : (process.env.SSH_KEY_FILE = old.f);
    old.k === undefined ? delete process.env.SSH_PRIVATE_KEY : (process.env.SSH_PRIVATE_KEY = old.k);
  }
});

test("installing the key logs in once with the password and appends it to authorized_keys", async () => {
  const home = tmp();
  const hostKey = ssh2.utils.generateKeyPairSync("ed25519").private;
  const server = new ssh2.Server({ hostKeys: [hostKey] }, (client) => {
    client.on("authentication", (ctx) => (ctx.method === "password" && ctx.username === "me" && ctx.password === "pw" ? ctx.accept() : ctx.reject(["password"])));
    client.on("ready", () => client.on("session", (accept) => accept().on("exec", (acceptExec, _r, info) => {
      const stream = acceptExec();
      execFile("sh", ["-c", info.command], { env: { ...process.env, HOME: home } }, (err) => { stream.exit(err ? 1 : 0); stream.end(); });
    })));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const pub = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIabc homelab-os";
  const target = { host: "127.0.0.1", port, username: "me", password: "pw" };
  const known = path.join(tmp(), "known.json");
  try {
    const bad = await installServerKey({ ...target, password: "nope" }, pub, { knownFile: known });
    assert.ok(bad.error);
    assert.ok((await installServerKey(target, pub, { knownFile: known })).value.ok);
    assert.ok((await installServerKey(target, pub, { knownFile: known })).value.ok);
    const file = path.join(home, ".ssh", "authorized_keys");
    assert.equal(fs.readFileSync(file, "utf-8").split("\n").filter((l) => l === pub).length, 1);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.ok((await installServerKey(target, "ssh-ed25519 x; rm -rf /", { knownFile: known })).error);
  } finally { server.close(); }
});

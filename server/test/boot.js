// Boots the real server against a throwaway copy + data dir for integration tests.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

// Optional features are off in a fresh install; tests turn on what they exercise.
export async function boot(extraEnv = {}, features = { hostfs: true, ssh: true, lan: true }) {
  const PORT = 39100 + Math.floor(Math.random() * 800);
  const base = `http://127.0.0.1:${PORT}/api`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hl-"));
  fs.mkdirSync(path.join(tmp, "root/sub"), { recursive: true });
  const copy = path.join(tmp, "srv");
  fs.cpSync(path.resolve(here, ".."), copy, { recursive: true, filter: (s) => !/[\\/](data|node_modules|test)([\\/]|$)/.test(s) });
  fs.symlinkSync(path.resolve(here, "../node_modules"), path.join(copy, "node_modules"), "junction");
  const proc = spawn(process.execPath, ["index.js"], {
    cwd: copy,
    env: { ...process.env, PORT, FILE_ROOTS: `${path.join(tmp, "root")}=Test`, STACKS_DIR: path.join(tmp, "stacks"), JWT_SECRET: "test-secret-test-secret-test-secret", ...extraEnv },
    stdio: ["ignore", "inherit", "inherit"],
  });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + "/setup-status")).ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  const reg = await fetch(base + "/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "tester", password: "Passw0rd!long-enough" }) });
  const token = (await reg.json()).token;
  const call = (p, opts = {}) => fetch(base + p, { ...opts, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(opts.headers || {}) } });
  const post = (p, body) => call(p, { method: "POST", body: JSON.stringify(body) });
  const put = (p, body) => call(p, { method: "PUT", body: JSON.stringify(body) });
  await put("/settings", { features });
  return { base, tmp, token, call, post, put, stop: () => { proc.kill(); fs.rmSync(tmp, { recursive: true, force: true }); } };
}

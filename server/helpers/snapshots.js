import fs from "fs";
import path from "path";

// Every save and update keeps a copy of the compose file under
// <stack>/.history/, newest 20, so an older version can be loaded back.
const KEEP = 20;

export function snapshotCompose(dir, composeFile, reason = "save") {
  try {
    if (!composeFile || !fs.existsSync(composeFile)) return null;
    const hist = path.join(dir, ".history");
    fs.mkdirSync(hist, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const name = `${stamp}-${reason}.yaml`;
    fs.copyFileSync(composeFile, path.join(hist, name));
    const all = fs.readdirSync(hist).filter((f) => f.endsWith(".yaml")).sort();
    for (const old of all.slice(0, Math.max(0, all.length - KEEP))) fs.rmSync(path.join(hist, old), { force: true });
    return name;
  } catch {
    return null; // history is a convenience; never block a save
  }
}

export function listSnapshots(dir) {
  try {
    return fs.readdirSync(path.join(dir, ".history")).filter((f) => /^[\w.-]+\.yaml$/.test(f)).sort().reverse()
      .map((file) => ({ file, t: fs.statSync(path.join(dir, ".history", file)).mtimeMs, reason: file.replace(/\.yaml$/, "").split("-").pop() }));
  } catch {
    return [];
  }
}

export function readSnapshot(dir, file) {
  if (!/^[\w.-]+\.yaml$/.test(file)) return null;
  try {
    return fs.readFileSync(path.join(dir, ".history", file), "utf-8");
  } catch {
    return null;
  }
}

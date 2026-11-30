import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeAtomic } from "../helpers/stackFiles.js";

test("rewriting a file keeps its permissions; new files get the given mode", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-"));
  const f = path.join(dir, ".env");
  writeAtomic(f, "A=1", 0o600);
  assert.equal(fs.statSync(f).mode & 0o777, 0o600);
  fs.chmodSync(f, 0o640);
  writeAtomic(f, "A=2", 0o600);
  assert.equal(fs.statSync(f).mode & 0o777, 0o640);
  assert.equal(fs.readFileSync(f, "utf-8"), "A=2");
});

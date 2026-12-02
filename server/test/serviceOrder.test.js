import { test } from "node:test";
import assert from "node:assert/strict";
import { serviceKey, cleanOrder, withOrder } from "../helpers/serviceOrder.js";

test("a service is keyed by its container name, not its changing id", () => {
  assert.equal(serviceKey({ id: "abc", containerName: "frigate", name: "Frigate" }), "frigate");
  assert.equal(serviceKey({ id: "custom-1", name: "Router" }), "Router");
  assert.equal(serviceKey({ id: "x" }), "x");
});

test("cleanOrder keeps a short list of unique names and refuses anything else", () => {
  assert.deepEqual(cleanOrder(["a", "b", "a"]), ["a", "b"]);
  assert.equal(cleanOrder("a"), null);
  assert.equal(cleanOrder(["a", 3]), null);
  assert.equal(cleanOrder([""]), null);
  assert.equal(cleanOrder(["x".repeat(301)]), null);
  assert.equal(cleanOrder(Array.from({ length: 1001 }, (_, i) => String(i))), null);
});

test("withOrder gives each service its saved position, or null when it has none", () => {
  const out = withOrder([{ containerName: "b" }, { containerName: "a" }, { containerName: "new" }], ["a", "b"]);
  assert.deepEqual(out.map((s) => s.order), [1, 0, null]);
});

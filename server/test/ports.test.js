import { test } from "node:test";
import assert from "node:assert/strict";
import { pickWebPort } from "../helpers/ports.js";

// What Docker reports for the qBittorrent container in this setup.
const qbit = [
  { PrivatePort: 6881, PublicPort: 6881, Type: "tcp" },
  { PrivatePort: 6881, PublicPort: 6881, Type: "udp" },
  { PrivatePort: 8080, PublicPort: 8080, Type: "tcp" },
];

test("qBittorrent opens the web UI, not the peer port", () => {
  assert.equal(pickWebPort(qbit), 8080);
  assert.equal(pickWebPort([...qbit].reverse()), 8080);
});

test("an explicit label wins, and udp-only is ignored", () => {
  assert.equal(pickWebPort(qbit, { labelPort: "6881" }), 6881);
  assert.equal(pickWebPort([{ PrivatePort: 53, PublicPort: 53, Type: "udp" }]), null);
});

test("prefers a web container port, then the known port, then the lowest", () => {
  assert.equal(pickWebPort([{ PrivatePort: 9999, PublicPort: 9999, Type: "tcp" }, { PrivatePort: 80, PublicPort: 8084, Type: "tcp" }]), 8084);
  assert.equal(pickWebPort([{ PrivatePort: 7000, PublicPort: 7000, Type: "tcp" }, { PrivatePort: 7001, PublicPort: 7001, Type: "tcp" }], { wellKnown: 7001 }), 7001);
  assert.equal(pickWebPort([{ PrivatePort: 7002, PublicPort: 7002, Type: "tcp" }, { PrivatePort: 7001, PublicPort: 7001, Type: "tcp" }]), 7001);
});

test("a database-only container does not become a link to its database port", () => {
  assert.equal(pickWebPort([{ PrivatePort: 5432, PublicPort: 5432, Type: "tcp" }]), 5432); // only choice left; services.js hides db containers separately
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { sumPhysical } from "../helpers/netRates.js";

test("only real network cards are counted, so a stream is not counted twice", () => {
  const r = sumPhysical([
    { iface: "eth0", rx_sec: 1000, tx_sec: 2_000_000 },
    { iface: "lo", rx_sec: 5000, tx_sec: 5000 },
    { iface: "docker0", rx_sec: 0, tx_sec: 2_000_000 },
    { iface: "veth12ab", rx_sec: 0, tx_sec: 2_000_000 },
    { iface: "br-1f2e3d", rx_sec: 0, tx_sec: 2_000_000 },
    { iface: "tailscale0", rx_sec: 0, tx_sec: 2_000_000 },
    { iface: "wlan0", rx_sec: null, tx_sec: 500 },
  ]);
  assert.deepEqual(r, { rx: 1000, tx: 2_000_500, ifaces: ["eth0", "wlan0"] });
  assert.deepEqual(sumPhysical(undefined), { rx: 0, tx: 0, ifaces: [] });
});

import test from "node:test";
import assert from "node:assert/strict";
import { localNetworks, hostsOf, parseArp, isRandomMac, magicPacket, broadcastOf } from "../helpers/lanScan.js";

const iface = (address, netmask, extra = {}) => ({ family: "IPv4", address, netmask, internal: false, ...extra });

test("localNetworks keeps real private networks and skips docker, loopback and tailscale", () => {
  const nets = localNetworks({
    eth0: [iface("192.168.1.20", "255.255.255.0")],
    docker0: [iface("172.17.0.1", "255.255.0.0")],
    tailscale0: [iface("100.64.0.5", "255.192.0.0")],
    lo: [iface("127.0.0.1", "255.0.0.0", { internal: true })],
    wlan0: [iface("8.8.8.8", "255.255.255.0")],
  });
  assert.deepEqual(nets, [{ iface: "eth0", address: "192.168.1.20", bits: 24 }]);
});

test("hostsOf lists every host but our own address", () => {
  const hosts = hostsOf({ address: "192.168.1.20", bits: 24 });
  assert.equal(hosts.length, 253);
  assert.equal(hosts[0], "192.168.1.1");
  assert.ok(!hosts.includes("192.168.1.20"));
  assert.ok(!hosts.includes("192.168.1.255"));
});

test("hostsOf keeps big networks to a /22", () => {
  assert.equal(hostsOf({ address: "10.0.5.9", bits: 8 }).length, 1021);
});

test("parseArp reads complete entries only", () => {
  const text = [
    "IP address       HW type     Flags       HW address            Mask     Device",
    "192.168.1.1      0x1         0x2         AA:BB:CC:00:11:22     *        eth0",
    "192.168.1.9      0x1         0x0         00:00:00:00:00:00     *        eth0",
    "192.168.1.10     0x1         0x2         de:ad:be:ef:00:01     *        eth0",
  ].join("\n");
  assert.deepEqual(parseArp(text), [
    { ip: "192.168.1.1", mac: "aa:bb:cc:00:11:22", iface: "eth0" },
    { ip: "192.168.1.10", mac: "de:ad:be:ef:00:01", iface: "eth0" },
  ]);
});

test("isRandomMac spots the locally administered bit", () => {
  assert.equal(isRandomMac("da:a1:19:00:00:01"), true);
  assert.equal(isRandomMac("a4:83:e7:00:00:01"), false);
});

test("magicPacket is six 0xFF bytes then the MAC sixteen times", () => {
  const p = magicPacket("aa:bb:cc:00:11:22");
  assert.equal(p.length, 102);
  assert.deepEqual([...p.subarray(0, 6)], [255, 255, 255, 255, 255, 255]);
  assert.equal(p.subarray(6, 12).toString("hex"), "aabbcc001122");
  assert.equal(p.subarray(96).toString("hex"), "aabbcc001122");
  assert.throws(() => magicPacket("nope"));
});

test("broadcastOf gives the last address of the network", () => {
  assert.equal(broadcastOf({ address: "192.168.1.20", bits: 24 }), "192.168.1.255");
  assert.equal(broadcastOf({ address: "10.0.5.9", bits: 22 }), "10.0.7.255");
});

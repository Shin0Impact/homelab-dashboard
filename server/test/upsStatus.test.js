import { test } from "node:test";
import assert from "node:assert/strict";
import net from "net";
import { parseVars, interpret, readUps, upsStatus, upsTarget } from "../helpers/upsStatus.js";

const ANSWER = [
  "BEGIN LIST VAR ups",
  'VAR ups battery.charge "100"',
  'VAR ups battery.voltage "13.6"',
  'VAR ups device.model "AIN850-3"',
  'VAR ups input.voltage "231.0"',
  'VAR ups ups.load "18"',
  'VAR ups ups.status "OL CHRG"',
  'VAR ups ups.mfr "say \\"hi\\""',
  "END LIST VAR ups",
  "",
].join("\n");

function fake(reply) {
  return new Promise((resolve) => {
    const server = net.createServer((s) => {
      s.on("data", (d) => {
        if (reply === null) return;
        s.write(typeof reply === "function" ? reply(d.toString()) : reply);
      });
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

test("parseVars reads values and unescapes quotes", () => {
  const v = parseVars(ANSWER);
  assert.equal(v["battery.charge"], "100");
  assert.equal(v["ups.mfr"], 'say "hi"');
  assert.equal(Object.keys(v).length, 7);
});

test("interpret reads the status flags", () => {
  assert.equal(interpret({ "ups.status": "OL" }).state, "online");
  assert.equal(interpret({ "ups.status": "OB DISCHRG" }).state, "battery");
  assert.equal(interpret({ "ups.status": "OB LB" }).state, "low");
  assert.equal(interpret({ "ups.status": "OL RB" }).replaceBattery, true);
  assert.equal(interpret({}).state, "unknown");
});

test("interpret turns numbers into numbers and missing ones into null", () => {
  const r = interpret({ "ups.status": "OL", "battery.charge": "97", "ups.load": "18", "input.voltage": "abc" });
  assert.equal(r.battery, 97);
  assert.equal(r.load, 18);
  assert.equal(r.inputVoltage, null);
  assert.equal(r.outputVoltage, null);
});

test("upsTarget uses the local defaults and ignores bad values", () => {
  assert.deepEqual(upsTarget({}), { host: "127.0.0.1", port: 3493, name: "ups" });
  assert.deepEqual(upsTarget({ UPS_PORT: "99999", UPS_NAME: "bad name!" }), { host: "127.0.0.1", port: 3493, name: "ups" });
  assert.equal(upsTarget({ UPS_NAME: "rack-ups" }).name, "rack-ups");
});

test("upsStatus reads a NUT server and only asks to list variables", async () => {
  let asked = "";
  const { server, port } = await fake((q) => { asked = q; return ANSWER; });
  const r = await upsStatus({ host: "127.0.0.1", port, name: "ups" });
  server.close();
  assert.equal(asked, "LIST VAR ups\n");
  assert.equal(r.reachable, true);
  assert.equal(r.state, "online");
  assert.equal(r.battery, 100);
  assert.equal(r.load, 18);
  assert.equal(r.inputVoltage, 231);
  assert.equal(r.charging, true);
});

test("an unknown UPS name is explained", async () => {
  const { server, port } = await fake("ERR UNKNOWN-UPS\n");
  const r = await upsStatus({ host: "127.0.0.1", port, name: "other" });
  server.close();
  assert.equal(r.reachable, false);
  assert.match(r.reason, /no UPS named "other"/);
});

test("nothing listening is reported as unreachable", async () => {
  const { server, port } = await fake(ANSWER);
  await new Promise((r) => server.close(r));
  const r = await upsStatus({ host: "127.0.0.1", port, name: "ups" });
  assert.equal(r.reachable, false);
  assert.match(r.reason, /Nothing is listening/);
});

test("a server that never answers times out", async () => {
  const { server, port } = await fake(null);
  const r = await readUps({ host: "127.0.0.1", port, name: "ups" }, 200);
  server.close();
  assert.match(r.error, /No answer/);
});

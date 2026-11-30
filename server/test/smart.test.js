import { test } from "node:test";
import assert from "node:assert/strict";
import { summarise } from "../helpers/smart.js";

test("healthy SATA drive", () => {
  const r = summarise({ device: { name: "/dev/sda" }, model_name: "WDC Disk", smart_status: { passed: true }, temperature: { current: 34 }, power_on_time: { hours: 4800 },
    ata_smart_attributes: { table: [{ id: 5, raw: { value: 0 } }, { id: 197, raw: { value: 0 } }] } });
  assert.equal(r.status, "healthy");
  assert.equal(r.warnings.length, 0);
});

test("reallocated sectors raise a warning, failed SMART is failing", () => {
  const w = summarise({ smart_status: { passed: true }, ata_smart_attributes: { table: [{ id: 5, raw: { value: 12 } }] } });
  assert.equal(w.status, "warning");
  assert.match(w.warnings[0], /12 reallocated/);
  assert.equal(summarise({ smart_status: { passed: false } }).status, "failing");
});

test("NVMe wear and critical warning", () => {
  assert.equal(summarise({ smart_status: { passed: true }, nvme_smart_health_information_log: { percentage_used: 95 } }).status, "warning");
  assert.equal(summarise({ smart_status: { passed: true }, nvme_smart_health_information_log: { critical_warning: 1 } }).status, "failing");
});

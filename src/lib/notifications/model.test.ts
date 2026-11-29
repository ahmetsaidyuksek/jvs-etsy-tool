import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSetup, formatMoney, missingSetupCount, parseVars, SETUP_KEYS, type SetupInput } from "./model";

const base: SetupInput = {
  etsyConnected: true,
  driveConnected: true,
  driveRoot: true,
  pickerConfigured: true,
  cronSecret: true,
  defaults: { shipping: true, returnPolicy: true, readiness: true, taxonomy: true },
  sections: 1,
  activeProfiles: 1,
  mockupTemplates: 3,
  catalogColorModels: 1,
};

test("setup: all done -> nothing missing; optional steps do not count", () => {
  const all = buildSetup(base);
  assert.deepEqual(all.map((s) => s.key), [...SETUP_KEYS]);
  assert.equal(missingSetupCount(all), 0);
  const partial = buildSetup({ ...base, pickerConfigured: false, catalogColorModels: 0, defaults: { ...base.defaults, readiness: false } });
  assert.equal(missingSetupCount(partial), 1);
  assert.equal(partial.find((s) => s.key === "readiness")!.href, "/settings#varsayilanlar");
});

test("setup: drive root needs drive connection", () => {
  const s = buildSetup({ ...base, driveConnected: false, driveRoot: true });
  assert.equal(s.find((x) => x.key === "driveRoot")!.done, false);
  assert.equal(missingSetupCount(s), 2);
});

test("vars and money", () => {
  assert.deepEqual(parseVars('{"count":3,"name":"x","bad":{"a":1}}'), { count: 3, name: "x" });
  assert.deepEqual(parseVars("[1]"), {});
  assert.deepEqual(parseVars("nope"), {});
  assert.equal(formatMoney({ amount: 2499, divisor: 100, currency_code: "USD" }), "$24.99");
  assert.equal(formatMoney({ amount: 1000, divisor: 100, currency_code: "EUR" }), "10.00 EUR");
  assert.equal(formatMoney(null), "");
});

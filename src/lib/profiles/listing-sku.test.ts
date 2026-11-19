import assert from "node:assert/strict";
import { test } from "node:test";
import { baseListingSku, pickFreeListingSku, withSuffix } from "./listing-sku";

test("baseListingSku: SKU kodu + profil kodu", () => {
  assert.equal(baseListingSku("HAL-0001", "Comfort Colors Tişört"), "HAL-0001-CCT");
});

test("withSuffix ve pickFreeListingSku: cakismada -2, -3", () => {
  assert.equal(withSuffix("HAL-0001-CCT", 1), "HAL-0001-CCT");
  assert.equal(withSuffix("HAL-0001-CCT", 2), "HAL-0001-CCT-2");
  assert.equal(pickFreeListingSku("HAL-0001-CCT", new Set()), "HAL-0001-CCT");
  assert.equal(pickFreeListingSku("HAL-0001-CCT", new Set(["HAL-0001-CCT"])), "HAL-0001-CCT-2");
  assert.equal(pickFreeListingSku("HAL-0001-CCT", new Set(["hal-0001-cct", "HAL-0001-CCT-2"])), "HAL-0001-CCT-3");
});

test("withSuffix: 32 karakter siniri korunur", () => {
  const long = "A".repeat(32);
  const s = withSuffix(long, 2);
  assert.equal(s.length, 32);
  assert.ok(s.endsWith("-2"));
});

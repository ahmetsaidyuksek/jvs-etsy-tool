import { test } from "node:test";
import assert from "node:assert/strict";
import { nextEnabled } from "./unified-price-model";

test("nextEnabled: hepsi açıksa kapat, kapalı/karışıksa aç", () => {
  assert.equal(nextEnabled("on"), false);
  assert.equal(nextEnabled("mixed"), true);
  assert.equal(nextEnabled("off"), true);
});

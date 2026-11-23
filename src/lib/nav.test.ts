// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/nav.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { isNavActive } from "./nav";

test("en belirgin oge aktif: /satislar/baski acikken Satislar degil Baski merkezi", () => {
  assert.equal(isNavActive("/satislar/baski", "/satislar/baski"), true);
  assert.equal(isNavActive("/satislar/baski", "/satislar"), false);
  assert.equal(isNavActive("/satislar/baski/liste", "/satislar/baski"), true);
  assert.equal(isNavActive("/satislar", "/satislar"), true);
  assert.equal(isNavActive("/satislar/stok", "/satislar/baski"), false);
  assert.equal(isNavActive("/", "/"), true);
});

// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/components/listings/listing-price-table-model.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PriceMatrixEntry } from "@/lib/listing-types";
import { fullMatrix, isConsistent, type PricingAxes } from "./listing-pricing-state";
import { applyCellPrice, applyHeaderPrice, applyToggle, listingTableModel, MIXED } from "./listing-price-table-model";

const axes: PricingAxes = {
  sizeName: "Size",
  colorName: "Color",
  sizes: ["Short Sleeve / S", "Short Sleeve / M", "Sweatshirt / S", "One Size"],
  colors: ["White", "Black"],
  offSizes: new Set(["One Size"]),
  offColors: new Set(),
};
const base: PriceMatrixEntry[] = fullMatrix(axes, [], "both", 2000);
const price = (m: readonly PriceMatrixEntry[], s: string, c: string) => m.find((e) => e.keys[0] === s && e.keys[1] === c)?.priceCents;

test("model: gizli deger tabloda yok; hucre fiyati/off; baslikta ortak fiyat ya da karisik", () => {
  const m0 = applyCellPrice(base, axes, "s1", "c1", 3000);
  const m = applyToggle(m0, axes, ["s0|c0"], false);
  const t = listingTableModel(axes, "both", m);
  assert.deepEqual(t.groups.map((g) => g.key), ["Short Sleeve", "Sweatshirt"]);
  assert.equal(t.columns.length, 2);
  assert.equal(t.cells["s1|c1"].price, "30.00");
  assert.equal(t.cells["s0|c0"].off, true);
  assert.equal(t.cells["s0|c1"].off, false);
  assert.equal(t.cells["s3|c0"], undefined);
  assert.equal(t.allField.price, ""); // karisik
  assert.equal(t.allField.pricePh, MIXED);
  assert.equal(t.rowFields.s0.price, "20.00");
  assert.equal(t.rowFields.s1.price, ""); // s1: 20 ve 30
  assert.equal(t.colFields.c1.price, "");
  assert.equal(t.groupFields["Sweatshirt"].price, "20.00");
});

test("duzenlenebilirlik kipe gore (ilan)", () => {
  assert.equal(listingTableModel(axes, "none", base).editable.cell, false);
  assert.equal(listingTableModel(axes, "size", base).editable.row, true);
  assert.equal(listingTableModel(axes, "size", base).editable.col, false);
  assert.equal(listingTableModel(axes, "color", base).editable.col, true);
  assert.equal(listingTableModel(axes, "both", base).editable.cell, true);
});

test("baslik yazimi etkilenen tum kombinasyonlara (gizli dahil) yazar", () => {
  const all = applyHeaderPrice(base, axes, { kind: "all" }, 2500);
  assert.ok(all.every((e) => e.priceCents === 2500));
  const grp = applyHeaderPrice(base, axes, { kind: "group", key: "Short Sleeve", rowKeys: ["s0", "s1"] }, 2600);
  assert.equal(price(grp, "Short Sleeve / S", "Black"), 2600);
  assert.equal(price(grp, "Short Sleeve / M", "White"), 2600);
  assert.equal(price(grp, "Sweatshirt / S", "White"), 2000);
  const row = applyHeaderPrice(base, axes, { kind: "row", key: "s3" }, 1800); // gizli beden de yazilir (kip tutarliligi)
  assert.equal(price(row, "One Size", "White"), 1800);
  assert.equal(price(row, "One Size", "Black"), 1800);
  const col = applyHeaderPrice(base, axes, { kind: "col", key: "c1" }, 2200);
  assert.equal(price(col, "Sweatshirt / S", "Black"), 2200);
  assert.equal(price(col, "Sweatshirt / S", "White"), 2000);
});

test("size kipinde satir/grup yazimi matrisi kip ile tutarli birakir", () => {
  let m = applyHeaderPrice(base, axes, { kind: "group", key: "Short Sleeve", rowKeys: [] }, 2400);
  m = applyHeaderPrice(m, axes, { kind: "row", key: "s2" }, 2700);
  assert.equal(isConsistent("size", m), true);
  assert.equal(isConsistent("both", m), true);
  const c = applyHeaderPrice(base, axes, { kind: "col", key: "c0" }, 2300);
  assert.equal(isConsistent("size", c), false); // sutun yazimi satir tutarliligini bozar (salt both/color kipinde anlamli)
  const cell = applyCellPrice(base, axes, "s0", "c0", 2300);
  assert.equal(isConsistent("size", cell), false);
  assert.equal(isConsistent("both", cell), true);
});

test("hucre yazimi ve ac/kapat: yalniz hedef kombinasyonlar", () => {
  const m = applyCellPrice(base, axes, "s0", "c1", 3333);
  assert.equal(price(m, "Short Sleeve / S", "Black"), 3333);
  assert.equal(price(m, "Short Sleeve / S", "White"), 2000);
  const off = applyToggle(base, axes, ["s0|c0", "s0|c1", "s1|c0"], false);
  assert.equal(off.filter((e) => e.enabled === false).length, 3);
  const on = applyToggle(off, axes, ["s0|c0"], true);
  assert.equal(on.filter((e) => e.enabled === false).length, 2);
  assert.equal(price(on, "Short Sleeve / S", "White"), 2000); // fiyat korunur
  // gecersiz anahtar etkisiz
  assert.deepEqual(applyHeaderPrice(base, axes, { kind: "row", key: "zzz" }, 1), base);
});

// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/components/listings/listing-pricing-state.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PriceMatrixEntry } from "@/lib/listing-types";
import {
  allPrice,
  applyMode,
  commonPrice,
  deriveAxes,
  enabledCounts,
  fullMatrix,
  initialPricing,
  isConsistent,
  matrixForSave,
  pricingProblem,
  scopeFromValue,
  scopeToValue,
  setCell,
  setColor,
  setEnabled,
  setScope,
  setSizes,
  sizePrice,
  sizeRuns,
  sizesPrice,
  syncPricingOnVariationChange,
  type AxisVariation,
} from "./listing-pricing-state";

const rows = (sizes: string[], colors: string[]): AxisVariation[] => [
  ...sizes.map((value) => ({ propertyName: "Size", value, isEnabled: true })),
  ...colors.map((value) => ({ propertyName: "Color", value, isEnabled: true })),
];
const e = (s: string, c: string, priceCents: number, enabled?: boolean): PriceMatrixEntry =>
  enabled === false ? { keys: [s, c], priceCents, enabled } : { keys: [s, c], priceCents };

test("deriveAxes: tam iki ozellik gerekir", () => {
  assert.equal(deriveAxes(rows(["S"], [])), null);
  assert.equal(deriveAxes([{ propertyName: "Size", value: "S" }]), null);
  const a = deriveAxes(rows(["S", "M", "S"], ["Black"]));
  assert.deepEqual(a?.sizes, ["S", "M"]);
  assert.deepEqual(a?.colors, ["Black"]);
  assert.equal(a?.sizeName, "Size");
});

test("deriveAxes: tum kopyalari kapali deger off sayilir", () => {
  const a = deriveAxes([
    { propertyName: "Size", value: "S", isEnabled: false },
    { propertyName: "Size", value: "M" },
    { propertyName: "Color", value: "Black" },
  ]);
  assert.deepEqual([...(a?.offSizes ?? [])], ["S"]);
});

test("commonPrice: en sik, esitlikte en yuksek", () => {
  assert.equal(commonPrice([10, 10, 20]), 10);
  assert.equal(commonPrice([10, 20]), 20);
  assert.equal(commonPrice([]), null);
});

test("applyMode size: bedenin en sik fiyati tum renklere", () => {
  const m = [e("S", "A", 10), e("S", "B", 10), e("S", "C", 12), e("M", "A", 20), e("M", "B", 30), e("M", "C", 20)];
  const r = applyMode("size", m);
  assert.equal(r.changed, true);
  assert.deepEqual(r.matrix.map((x) => x.priceCents), [10, 10, 10, 20, 20, 20]);
  assert.equal(isConsistent("size", r.matrix), true);
  assert.equal(isConsistent("size", m), false);
});

test("applyMode: esitlikte en yuksek, tutarliysa degismez, enabled korunur", () => {
  const m = [e("S", "A", 10), e("S", "B", 20, false)];
  const r = applyMode("size", m);
  assert.deepEqual(r.matrix.map((x) => x.priceCents), [20, 20]);
  assert.equal(r.matrix[1].enabled, false);
  assert.equal(applyMode("size", r.matrix).changed, false);
  assert.equal(applyMode("both", m).changed, false);
  const none = applyMode("none", [e("S", "A", 10), e("S", "B", 10), e("M", "A", 15)]);
  assert.deepEqual(none.matrix.map((x) => x.priceCents), [10, 10, 10]);
});

test("duzenleme: beden/grup/renk/hucre/kapsam", () => {
  const axes = deriveAxes(rows(["Short Sleeve / S", "Short Sleeve / M", "Hoodie / S"], ["A", "B"]))!;
  let m = fullMatrix(axes, [], "both", 1000);
  assert.equal(m.length, 6);
  assert.equal(allPrice(m), 1000);
  m = setSizes(m, ["Short Sleeve / S", "Short Sleeve / M"], 1500);
  assert.equal(sizesPrice(m, ["Short Sleeve / S", "Short Sleeve / M"]), 1500);
  assert.equal(sizePrice(m, "Hoodie / S"), 1000);
  m = setCell(m, "Short Sleeve / S", "A", 1700);
  assert.equal(sizePrice(m, "Short Sleeve / S"), null);
  assert.equal(sizesPrice(m, ["Short Sleeve / S", "Short Sleeve / M"]), null);
  m = setColor(m, "B", 900);
  assert.equal(m.filter((x) => x.keys[1] === "B").every((x) => x.priceCents === 900), true);
  m = setScope(m, { kind: "group", group: "Hoodie" }, 2500);
  assert.equal(sizePrice(m, "Hoodie / S"), 2500);
  assert.deepEqual(scopeFromValue(scopeToValue({ kind: "group", group: "Hoodie" })), { kind: "group", group: "Hoodie" });
  assert.deepEqual(scopeFromValue("all"), { kind: "all" });
});

test("sizeRuns gruplar", () => {
  assert.deepEqual(sizeRuns(["A / S", "B / S", "A / M", "XL"]), [
    { group: "A", sizes: ["A / S", "A / M"] },
    { group: "B", sizes: ["B / S"] },
    { group: null, sizes: ["XL"] },
  ]);
});

test("setEnabled ve sayac", () => {
  const vs = rows(["S", "M"], ["A", "B"]);
  const axes = deriveAxes(vs)!;
  let pricing = initialPricing(vs, [], null, 1000);
  assert.equal(pricing.mode, "none");
  assert.equal(pricing.matrix.length, 4);
  pricing = { ...pricing, matrix: setEnabled(pricing.matrix, (s) => s === "S", false), touched: true };
  assert.deepEqual(enabledCounts(vs, pricing, 1000), { enabled: 2, total: 4 });
  assert.equal(pricingProblem(vs, pricing, 1000), null);
  const all = { ...pricing, matrix: setEnabled(pricing.matrix, () => true, false) };
  assert.match(pricingProblem(vs, all, 1000) ?? "", /etkin olmalı/);
  assert.equal(matrixForSave(axes, all, 1000).every((x) => x.enabled === false), true);
  const back = setEnabled(all.matrix, () => true, true);
  assert.equal(back.every((x) => x.enabled === undefined), true);
});

test("initialPricing: deger fiyatlarindan turetir ve kipi cikarir", () => {
  const vs: AxisVariation[] = [
    { propertyName: "Size", value: "S", price: 2000 },
    { propertyName: "Size", value: "M", price: 2500 },
    { propertyName: "Color", value: "A" },
    { propertyName: "Color", value: "B" },
  ];
  const p = initialPricing(vs, [], null, 1800);
  assert.equal(p.mode, "size");
  assert.deepEqual(p.matrix.map((x) => x.priceCents), [2000, 2000, 2500, 2500]);
  const stored = initialPricing(vs, [e("S", "A", 1000)], "both", 1800);
  assert.equal(stored.mode, "both");
  assert.equal(stored.matrix.length, 4);
});

test("fullMatrix: yeni kombinasyon kipe uyar, silinenler dusurulur", () => {
  const stored = [e("S", "A", 10), e("M", "A", 20)];
  const withB = fullMatrix(deriveAxes(rows(["S", "M"], ["A", "B"]))!, stored, "size", 99);
  assert.equal(isConsistent("size", withB), true);
  assert.deepEqual(withB.map((x) => x.priceCents), [10, 10, 20, 20]);
  const withL = fullMatrix(deriveAxes(rows(["S", "M", "L"], ["A"]))!, stored, "size", 99);
  assert.equal(withL.find((x) => x.keys[0] === "L")?.priceCents, 20); // esit sayida -> yuksek
  const dropped = fullMatrix(deriveAxes(rows(["S"], ["A"]))!, stored, "size", 99);
  assert.equal(dropped.length, 1);
});

test("syncPricingOnVariationChange: yeniden adlandirma matris anahtarini tasir", () => {
  const prev = [
    { key: "1", propertyName: "Size", value: "S" },
    { key: "2", propertyName: "Color", value: "Black" },
  ];
  const next = [
    { key: "1", propertyName: "Size", value: "Small" },
    { key: "2", propertyName: "Color", value: "Black" },
  ];
  const pricing = { mode: "both" as const, matrix: [e("S", "Black", 1234, false)], touched: false };
  const out = syncPricingOnVariationChange(prev, next, pricing);
  assert.deepEqual(out.matrix, [e("Small", "Black", 1234, false)]);
  assert.equal(out.touched, true);
  // Degisim yoksa dokunmus sayilmaz
  assert.equal(syncPricingOnVariationChange(prev, prev.map((r) => ({ ...r })), pricing), pricing);
  // Ekleme/silme dokunmus sayilir
  assert.equal(syncPricingOnVariationChange(prev, [...prev, { key: "3", propertyName: "Size", value: "M" }], pricing).touched, true);
  assert.equal(syncPricingOnVariationChange(prev, prev.slice(0, 1), pricing).touched, true);
});

test("pricingProblem: kipe uymayan matris reddedilir", () => {
  const vs = rows(["S", "M"], ["A"]);
  const bad = { mode: "none" as const, matrix: [e("S", "A", 10), e("M", "A", 20)], touched: true };
  assert.match(pricingProblem(vs, bad, 1000) ?? "", /uymuyor/);
  assert.equal(pricingProblem(vs, { ...bad, mode: "size" }, 1000), null);
});

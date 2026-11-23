// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/stock/resolve.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { compareSizes, detectPrefixes, gridFromProfile, matchRule, resolveBlank, stripSizePrefix, type StockRule } from "./resolve";

// Gercek profil bicimi: 4 grup, her biri ayri bos urun
const rules: StockRule[] = [
  { profileId: "P", sizePrefix: "Short Sleeve", productId: "cc1717" },
  { profileId: "P", sizePrefix: "Long Sleeve", productId: "cc6014" },
  { profileId: "P", sizePrefix: "Sweatshirt", productId: "g18000" },
  { profileId: "P", sizePrefix: "Youth", productId: "cc9018" },
  { profileId: "Q", sizePrefix: "", productId: "any" },
];

describe("stripSizePrefix", () => {
  test("on eki ve ayiriciyi atar", () => {
    assert.equal(stripSizePrefix("Short Sleeve / S", "Short Sleeve"), "S");
    assert.equal(stripSizePrefix("short sleeve/ XL", "Short Sleeve"), "XL");
    assert.equal(stripSizePrefix("Long Sleeve - 2XL", "Long Sleeve"), "2XL");
    assert.equal(stripSizePrefix("Youth: XS", "Youth"), "XS");
  });
  test("uymayan / yarim kelime / yalniz grup", () => {
    assert.equal(stripSizePrefix("Sweatshirt / L", "Short Sleeve"), undefined);
    assert.equal(stripSizePrefix("Long Sleeveless / M", "Long Sleeve"), undefined);
    assert.equal(stripSizePrefix("Youth", "Youth"), null);
  });
  test("bos on ek: degerin kendisi", () => {
    assert.equal(stripSizePrefix(" M ", ""), "M");
  });
});

describe("matchRule / resolveBlank", () => {
  test("dort grup dort kuralla eslenir", () => {
    const r = (size: string) => resolveBlank(rules, { profileId: "P", color: "Black", size });
    assert.deepEqual(r("Short Sleeve / S"), { ok: true, productId: "cc1717", color: "Black", size: "S" });
    assert.deepEqual(r("Long Sleeve / M"), { ok: true, productId: "cc6014", color: "Black", size: "M" });
    assert.deepEqual(r("Sweatshirt / L"), { ok: true, productId: "g18000", color: "Black", size: "L" });
    assert.deepEqual(r("Youth / XS"), { ok: true, productId: "cc9018", color: "Black", size: "XS" });
  });
  test("en uzun on ek kazanir, bos on ek son care", () => {
    const rs: StockRule[] = [
      { profileId: "P", sizePrefix: "", productId: "fallback" },
      { profileId: "P", sizePrefix: "Long", productId: "long" },
      { profileId: "P", sizePrefix: "Long Sleeve", productId: "ls" },
    ];
    assert.equal(matchRule(rs, "P", "Long Sleeve / M")?.rule.productId, "ls");
    assert.equal(matchRule(rs, "P", "Long / M")?.rule.productId, "long");
    assert.equal(matchRule(rs, "P", "XL")?.rule.productId, "fallback");
  });
  test("bos on ekli kural beden degerini aynen kullanir", () => {
    assert.deepEqual(resolveBlank(rules, { profileId: "Q", color: "Red", size: "XXL" }), { ok: true, productId: "any", color: "Red", size: "XXL" });
  });
  test("eslesmeyenler nedenle isaretlenir", () => {
    assert.deepEqual(resolveBlank(rules, { profileId: null, color: "A", size: "S" }), { ok: false, reason: "no-profile" });
    assert.deepEqual(resolveBlank(rules, { profileId: "P", color: null, size: "Short Sleeve / S" }), { ok: false, reason: "no-color" });
    assert.deepEqual(resolveBlank(rules, { profileId: "P", color: "A", size: null }), { ok: false, reason: "no-size" });
    assert.deepEqual(resolveBlank(rules, { profileId: "P", color: "A", size: "Tank / S" }), { ok: false, reason: "no-rule" });
    assert.deepEqual(resolveBlank(rules, { profileId: "Z", color: "A", size: "Short Sleeve / S" }), { ok: false, reason: "no-rule" });
  });
});

describe("yardimcilar", () => {
  test("gridFromProfile: urune giden bedenler x renkler", () => {
    const sizes = ["Short Sleeve / S", "Short Sleeve / M", "Long Sleeve / M", "Youth / XS"];
    const g = gridFromProfile(rules, "P", "cc1717", sizes, ["Black", "white", "Black"]);
    assert.deepEqual(g, [
      { color: "Black", size: "S" },
      { color: "Black", size: "M" },
      { color: "white", size: "S" },
      { color: "white", size: "M" },
    ]);
  });
  test("detectPrefixes gruplari bulur", () => {
    assert.deepEqual(detectPrefixes(["Short Sleeve / S", "Short Sleeve / M", "Youth / XS", "XL"]), ["Short Sleeve", "Youth"]);
    assert.deepEqual(detectPrefixes(["S", "M"]), []);
  });
  test("compareSizes standart sira", () => {
    assert.deepEqual(["XL", "S", "2XL", "M", "L", "XS"].sort(compareSizes), ["XS", "S", "M", "L", "XL", "2XL"]);
  });
});

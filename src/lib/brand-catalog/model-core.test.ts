// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/brand-catalog/model-core.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanCosts, cleanSizes, cleanUnavailable, cmToIn, comboKey, inToCm, missingSizesFor, sortColors, splitSizeInput } from "./model-core";

test("bedenler: bol, temizle, tekrar (harf duyarsiz) atilir, sira korunur", () => {
  assert.deepEqual(splitSizeInput("S, M;L\nXL\t2XL"), ["S", "M", "L", "XL", "2XL"]);
  assert.deepEqual(cleanSizes([" S ", "m", "M", "", "2XL", "s"]), ["S", "m", "2XL"]);
});

test("renk siralama: A-Z, once koyu, once acik, liste sirasi", () => {
  const c = [
    { name: "White", shade: "light" as const, rank: 1 },
    { name: "black", shade: "dark" as const, rank: 3 },
    { name: "Pepper", shade: "dark" as const, rank: 2 },
    { name: "Butter", shade: "light" as const, rank: 4 },
  ];
  assert.deepEqual(sortColors(c, "alpha").map((x) => x.name), ["black", "Butter", "Pepper", "White"]);
  assert.deepEqual(sortColors(c, "darkFirst").map((x) => x.name), ["black", "Pepper", "Butter", "White"]);
  assert.deepEqual(sortColors(c, "lightFirst").map((x) => x.name), ["Butter", "White", "black", "Pepper"]);
  assert.deepEqual(sortColors(c, "list").map((x) => x.name), ["White", "Pepper", "black", "Butter"]);
});

test("olmayan kombinasyonlar: yalnizca modelin beden/renkleri kalir; renk icin eksik bedenler", () => {
  const u = cleanUnavailable(JSON.stringify([comboKey("3XL", "c1"), comboKey("XS", "c1"), comboKey("3XL", "eski"), 5]), ["S", "3XL"], ["c1", "c2"]);
  assert.deepEqual(u, ["3XL|c1"]);
  assert.deepEqual(missingSizesFor(["3XL|c1", "S|c2"], "c1"), ["3XL"]);
  assert.deepEqual(cleanUnavailable("bozuk", ["S"], ["c1"]), []);
});

test("maliyet: yalnizca modelin bedenleri, gecerli sayi, 2 ondalik; inc/cm", () => {
  assert.deepEqual(cleanCosts('{"S":4.2,"M":"4.256","XL":-1,"2XL":"","yok":3}', ["S", "M", "XL", "2XL"]), { S: 4.2, M: 4.26 });
  assert.deepEqual(cleanCosts({ S: 2000 }, ["S"]), {});
  assert.equal(inToCm(20), 50.8);
  assert.equal(cmToIn(50.8), 20);
});

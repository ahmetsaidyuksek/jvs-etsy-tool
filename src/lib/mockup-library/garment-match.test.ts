import assert from "node:assert/strict";
import { test } from "node:test";
import { garmentSkipNote, garmentTypeAllowed, sizesCarryGarmentTypes, splitByGarmentType, startsWithType } from "./garment-match";

const KNOWN = ["Short Sleeve", "Long Sleeve", "Sweatshirt", "Hoodie", "Tank Top"];

test("startsWithType: buyuk/kucuk harf duyarsiz, kelime sinirli", () => {
  assert.ok(startsWithType("Long Sleeve / M", "long sleeve"));
  assert.ok(startsWithType("  LONG   sleeve", "Long Sleeve"));
  assert.ok(!startsWithType("Hoodies / M", "Hoodie"));
  assert.ok(!startsWithType("Youth Short Sleeve / S", "Short Sleeve"));
  assert.ok(!startsWithType("M", ""));
});

test("turu bos mockup her yerde kullanilir", () => {
  assert.ok(garmentTypeAllowed("", ["Long Sleeve / M"], KNOWN));
  assert.ok(garmentTypeAllowed("  ", [], KNOWN));
});

test("tur, bedenlerden biriyle basliyorsa kullanilir; hicbiriyle baslamiyorsa elenir", () => {
  const sizes = ["Short Sleeve / S", "Short Sleeve / M", "Long Sleeve / M"];
  assert.ok(garmentTypeAllowed("Long Sleeve", sizes, KNOWN));
  assert.ok(garmentTypeAllowed("Short Sleeve", sizes, KNOWN));
  assert.ok(!garmentTypeAllowed("Hoodie", sizes, KNOWN));
});

test("duz bedenli profil (S, M, L) turle ayirmaz: hicbir mockup elenmez", () => {
  assert.ok(!sizesCarryGarmentTypes(["S", "M", "L"], KNOWN));
  assert.ok(garmentTypeAllowed("Long Sleeve", ["S", "M", "L"], KNOWN));
  assert.ok(garmentTypeAllowed("Hoodie", [], KNOWN));
});

test("bilinmeyen (ozel) tur: yalnizca ayni onekli bedeni varsa kullanilir", () => {
  assert.ok(garmentTypeAllowed("Raglan", ["Raglan / S", "Hoodie / S"], KNOWN));
  assert.ok(!garmentTypeAllowed("Raglan", ["Hoodie / S"], KNOWN));
  assert.ok(garmentTypeAllowed("Raglan", ["S", "M"], KNOWN));
});

test("splitByGarmentType: ayirir, elenen turler benzersiz ve not metni", () => {
  const items = [
    { id: 1, garmentType: "Long Sleeve" },
    { id: 2, garmentType: "" },
    { id: 3, garmentType: "Hoodie" },
    { id: 4, garmentType: "hoodie" },
    { id: 5, garmentType: "Short Sleeve" },
  ];
  const r = splitByGarmentType(items, ["Short Sleeve / S", "Short Sleeve / M"], KNOWN);
  assert.deepEqual(r.allowed.map((i) => i.id), [2, 5]);
  assert.deepEqual(r.excluded.map((i) => i.id), [1, 3, 4]);
  assert.deepEqual(r.excludedTypes, ["Long Sleeve", "Hoodie"]);
  assert.equal(garmentSkipNote("Long Sleeve"), "Long Sleeve mockup'ı bu profilde Long Sleeve bedeni olmadığı için atlandı.");
  const none = splitByGarmentType(items, ["S", "M"], KNOWN);
  assert.equal(none.excluded.length, 0);
});

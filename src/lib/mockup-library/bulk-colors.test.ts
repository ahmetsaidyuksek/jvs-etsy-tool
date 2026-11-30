import { test } from "node:test";
import assert from "node:assert/strict";
import { hexLightness, parseColorLines } from "./bulk-colors";

test("parseColorLines: ad, kod, ton; ayiricilar ve bos satirlar", () => {
  const r = parseColorLines("Banana, #F3E7A2, light\nBerry\t8A3C5C\tdark\n\nChalky Mint | #a9d9c8\nTrue Navy");
  assert.deepEqual(
    r.rows.map((x) => [x.name, x.hex, x.shade]),
    [
      ["Banana", "#F3E7A2", "light"],
      ["Berry", "#8A3C5C", "dark"],
      ["Chalky Mint", "#A9D9C8", "light"],
      ["True Navy", null, "light"],
    ],
  );
  assert.equal(r.rows[2].shadeGiven, false);
});

test("parseColorLines: ton yoksa koddan tahmin; tekrar ve gecersiz ayrilir; Turkce ton", () => {
  const r = parseColorLines("Midnight, #2C3343\nmidnight\nPepper, koyu\n#123456");
  assert.deepEqual(r.rows.map((x) => [x.name, x.shade]), [
    ["Midnight", "dark"],
    ["Pepper", "dark"],
  ]);
  assert.deepEqual(r.duplicates, ["midnight"]);
  assert.deepEqual(r.invalid, ["#123456"]);
});

test("hexLightness", () => {
  assert.ok(hexLightness("#FFFFFF") > 0.99);
  assert.ok(hexLightness("#000000") < 0.01);
});

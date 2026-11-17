// Çalıştırma: npx -y tsx@4.20.6 --test src/lib/uploads/naming.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { deriveSkuTone, designFileName, extensionOf } from "./naming";

test("designFileName", () => {
  assert.equal(designFileName("CHR-0001", 1, "front", "png"), "CHR-0001 - 1.png");
  assert.equal(designFileName("CHR-0001", 2, "back", "PNG"), "CHR-0001 - 2 - arka.png");
  assert.equal(designFileName("CHR-0001", 10, "sleeve", ".JPG"), "CHR-0001 - 10 - kol.jpg");
  assert.equal(designFileName("HAL-0012", 3, "front", "webp"), "HAL-0012 - 3.webp");
  assert.ok(!/light|dark|any/i.test(designFileName("CHR-0001", 1, "front", "png")));
});

test("extensionOf", () => {
  assert.equal(extensionOf("Kedi_Front.PNG"), "png");
  assert.equal(extensionOf("noext"), "");
});

test("deriveSkuTone", () => {
  assert.equal(deriveSkuTone([]), "any");
  assert.equal(deriveSkuTone(["light", "light"]), "light");
  assert.equal(deriveSkuTone(["dark"]), "dark");
  assert.equal(deriveSkuTone(["light", "dark"]), "any");
  assert.equal(deriveSkuTone(["any", "light"]), "any");
});

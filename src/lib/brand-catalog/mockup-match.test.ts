// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/brand-catalog/mockup-match.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { garmentGroup, garmentMatches, hasPrintBox, modelMockupStatus } from "./mockup-match";

test("urun grubu: TR/EN es anlamlilar", () => {
  assert.equal(garmentGroup("T-Shirt"), "tshirt");
  assert.equal(garmentGroup("Kısa kollu tişört"), "tshirt");
  assert.equal(garmentGroup("Unisex Tee"), "tshirt");
  assert.equal(garmentGroup("Crewneck Sweatshirt"), "sweatshirt");
  assert.equal(garmentGroup("Uzun kollu tişört"), "longsleeve");
  assert.equal(garmentGroup("Hoodie"), "hoodie");
  assert.equal(garmentGroup(""), "");
  assert.ok(garmentMatches("", { kind: "Kupa", name: "Mug" }));
  assert.ok(garmentMatches("Sweatshirt", { kind: "Sweatshirt", name: "Crewneck" }));
  assert.ok(!garmentMatches("T-Shirt", { kind: "Sweatshirt", name: "Crewneck" }));
  assert.ok(garmentMatches("T-Shirt", { kind: "Kısa kollu tişört", name: "Heavyweight" }));
});

test("model mockup durumu: eslesen, rengi eksik, kutusuz", () => {
  const st = modelMockupStatus(
    { kind: "T-Shirt", name: "Tee", colors: [{ id: "b", name: "Black" }, { id: "w", name: "White" }, { id: "p", name: "Pepper" }] },
    [
      { id: "m1", colorId: "b", colorName: "Black", garmentType: "T-Shirt", fileName: "black.jpg", hasBox: true },
      { id: "m2", colorId: "w", colorName: "White", garmentType: "", fileName: "white.jpg", hasBox: false },
      { id: "m3", colorId: "p", colorName: "Pepper", garmentType: "Sweatshirt", fileName: "pepper-sweat.jpg", hasBox: true },
      { id: "m4", colorId: "x", colorName: "Navy", garmentType: "", fileName: "navy.jpg", hasBox: true },
    ],
  );
  assert.deepEqual(st.matched, ["m1", "m2"]);
  assert.deepEqual(st.missingColors, ["Pepper"]);
  assert.deepEqual(st.noBox.map((x) => x.id), ["m2"]);
  assert.ok(hasPrintBox('[{"x":1}]'));
  assert.ok(!hasPrintBox("[]"));
});

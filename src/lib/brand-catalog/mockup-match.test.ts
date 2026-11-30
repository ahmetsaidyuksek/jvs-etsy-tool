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

test("modelMockupStatus.rows: hazir / baski alani yok / mockup yok renk basina", () => {
  const model = { kind: "T-shirt", name: "Tee", colors: [{ id: "a", name: "Black" }, { id: "b", name: "White" }, { id: "c", name: "Navy" }] };
  const st = modelMockupStatus(model, [
    { id: "m1", colorId: "a", colorName: "Black", garmentType: "", fileName: "1", hasBox: true },
    { id: "m2", colorId: "a", colorName: "Black", garmentType: "", fileName: "2", hasBox: false },
    { id: "m3", colorId: "b", colorName: "White", garmentType: "T-Shirt", fileName: "3", hasBox: false },
    { id: "m4", colorId: "c", colorName: "Navy", garmentType: "Hoodie", fileName: "4", hasBox: true },
  ]);
  assert.deepEqual(
    st.rows.map((r) => [r.colorName, r.state, r.withBox, r.mockups]),
    [
      ["Black", "ready", 1, 2],
      ["White", "noBox", 0, 1],
      ["Navy", "missing", 0, 0],
    ],
  );
});

test("modele bagli mockup yalnizca o modele uyar; tur kurali atlanir", () => {
  const colors = [{ id: "a", name: "Black" }];
  const lib = [
    { id: "m1", colorId: "a", colorName: "Black", garmentType: "Hoodie", modelIds: ["cc1717"], fileName: "1", hasBox: true },
    { id: "m2", colorId: "a", colorName: "Black", garmentType: "", modelIds: ["g5000"], fileName: "2", hasBox: true },
    { id: "m3", colorId: "a", colorName: "Black", garmentType: "", fileName: "3", hasBox: true },
  ];
  assert.deepEqual(modelMockupStatus({ id: "cc1717", kind: "T-shirt", name: "Tee", colors }, lib).matched, ["m1", "m3"]);
  assert.deepEqual(modelMockupStatus({ id: "g5000", kind: "T-shirt", name: "Tee", colors }, lib).matched, ["m2", "m3"]);
});

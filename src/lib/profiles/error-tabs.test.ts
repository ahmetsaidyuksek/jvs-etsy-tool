import { test } from "node:test";
import assert from "node:assert/strict";
import { errorCountsByTab, tabForErrorKey } from "./error-tabs";

test("tabForErrorKey: alan -> sekme, bilinmeyen -> genel", () => {
  assert.equal(tabForErrorKey("tags"), "ek-alanlar");
  assert.equal(tabForErrorKey("variations.0.name"), "varyasyonlar");
  assert.equal(tabForErrorKey("personalization.questions.1.text"), "kisisellestirme");
  assert.equal(tabForErrorKey("bilinmeyen"), "genel");
});

test("errorCountsByTab: yalnizca ust duzey anahtarlar sayilir", () => {
  const counts = errorCountsByTab({
    name: "x",
    price: "y",
    variations: "z",
    "variations.0.name": "z",
    taxonomyId: "t",
  });
  assert.deepEqual(counts, { genel: 1, varyasyonlar: 2, etsy: 1 });
});

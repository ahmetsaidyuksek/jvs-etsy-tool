import { test } from "node:test";
import assert from "node:assert/strict";
import { errorCountsByStep, firstErrorStep, hasAdvancedError, readinessTarget, resolveStepHash, stepForErrorKey } from "./steps";

test("stepForErrorKey: alan -> adim, bilinmeyen -> urun", () => {
  assert.equal(stepForErrorKey("tags"), "urun");
  assert.equal(stepForErrorKey("variations.0.name"), "varyasyon");
  assert.equal(stepForErrorKey("personalization.questions.1.text"), "etsy");
  assert.equal(stepForErrorKey("materials"), "etsy");
  assert.equal(stepForErrorKey("bilinmeyen"), "urun");
});

test("errorCountsByStep: yalnizca ust duzey anahtarlar sayilir", () => {
  const counts = errorCountsByStep({ name: "x", price: "y", variations: "z", "variations.0.name": "z", taxonomyId: "t", materials: "m" });
  assert.deepEqual(counts, { urun: 1, varyasyon: 2, etsy: 2 });
  assert.equal(firstErrorStep(counts), "urun");
  assert.equal(firstErrorStep({ etsy: 1 }), "etsy");
  assert.equal(firstErrorStep({}), null);
});

test("hasAdvancedError", () => {
  assert.equal(hasAdvancedError({ itemWeight: "x" }), true);
  assert.equal(hasAdvancedError({ name: "x" }), false);
});

test("resolveStepHash: yeni ve eski hash'ler", () => {
  assert.deepEqual(resolveStepHash("#urun"), { step: "urun" });
  assert.deepEqual(resolveStepHash("#genel"), { step: "urun" });
  assert.deepEqual(resolveStepHash("#varyasyonlar"), { step: "varyasyon" });
  assert.deepEqual(resolveStepHash("#fiyat"), { step: "varyasyon", anchor: "fiyat" });
  assert.deepEqual(resolveStepHash("#bedenler"), { step: "varyasyon" });
  assert.deepEqual(resolveStepHash("#etsy-ayarlari"), { step: "etsy" });
  assert.deepEqual(resolveStepHash("#kisisellestirme"), { step: "etsy", anchor: "kisisellestirme" });
  assert.deepEqual(resolveStepHash("#gorseller"), { step: "medya", anchor: "gorseller" });
  assert.deepEqual(resolveStepHash("#bos-mockup"), { step: "medya", anchor: "bos-mockup-eslestirme" });
  assert.deepEqual(resolveStepHash("#bagli-ilanlar"), { panel: "linked" });
  assert.equal(resolveStepHash("#yok"), null);
  assert.equal(resolveStepHash(""), null);
});

test("readinessTarget", () => {
  assert.equal(readinessTarget("mockup-Red").step, "medya");
  assert.equal(readinessTarget("shipping").step, "etsy");
  assert.equal(readinessTarget("limit").step, "varyasyon");
});

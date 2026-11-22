import { test } from "node:test";
import assert from "node:assert/strict";
import { firstErrorTab, hashToId, nextTabIndex, pickInitialTab, resolveTabFromHash } from "./resolve";

const tabs = [
  { id: "genel" },
  { id: "varyasyonlar", anchors: ["fiyat", "bedenler"] },
  { id: "etsy" },
];

test("hashToId: # atilir, kodlama cozulur", () => {
  assert.equal(hashToId("#genel"), "genel");
  assert.equal(hashToId("genel"), "genel");
  assert.equal(hashToId("#a%20b"), "a b");
  assert.equal(hashToId("#%E0%A4%A"), "%E0%A4%A");
  assert.equal(hashToId(""), "");
});

test("resolveTabFromHash: sekme id'si ve ic anchor", () => {
  assert.equal(resolveTabFromHash("#etsy", tabs), "etsy");
  assert.equal(resolveTabFromHash("#fiyat", tabs), "varyasyonlar");
  assert.equal(resolveTabFromHash("#bedenler", tabs), "varyasyonlar");
  assert.equal(resolveTabFromHash("#yok", tabs), null);
  assert.equal(resolveTabFromHash("", tabs), null);
});

test("pickInitialTab: hash > varsayilan > ilk", () => {
  assert.equal(pickInitialTab("#etsy", tabs, "genel"), "etsy");
  assert.equal(pickInitialTab("#yok", tabs, "etsy"), "etsy");
  assert.equal(pickInitialTab("", tabs, "gecersiz"), "genel");
  assert.equal(pickInitialTab("", [], undefined), null);
});

test("firstErrorTab: ilk hatali sekme", () => {
  assert.equal(firstErrorTab([{ id: "a" }, { id: "b", errorCount: 2 }, { id: "c", errorCount: 1 }]), "b");
  assert.equal(firstErrorTab([{ id: "a", errorCount: 0 }]), null);
});

test("nextTabIndex: cevrimsel ok gezintisi", () => {
  assert.equal(nextTabIndex(3, 2, "ArrowRight"), 0);
  assert.equal(nextTabIndex(3, 0, "ArrowLeft"), 2);
  assert.equal(nextTabIndex(3, 1, "Home"), 0);
  assert.equal(nextTabIndex(3, 1, "End"), 2);
  assert.equal(nextTabIndex(3, 1, "a"), null);
  assert.equal(nextTabIndex(0, 0, "Home"), null);
});

import { listingErrorCounts, listingTabForErrorKey } from "./listing-error-tabs";

test("ilan hata sekmeleri", () => {
  assert.equal(listingTabForErrorKey("title"), "temel");
  assert.equal(listingTabForErrorKey("pricing"), "varyasyonlar");
  assert.equal(listingTabForErrorKey("images.0.url"), "gorseller");
  assert.equal(listingTabForErrorKey("shippingProfileId"), "etsy");
  assert.deepEqual(listingErrorCounts({ title: "a", price: "b", variations: "c", "variations.0": "d" }), { temel: 2, varyasyonlar: 1 });
});

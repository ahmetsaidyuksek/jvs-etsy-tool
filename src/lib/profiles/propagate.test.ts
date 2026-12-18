// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/profiles/propagate.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PricingProfile } from "./build-listing";
import { buildProfilePricing } from "./build-listing";
import {
  detectManualEdits,
  diffMedia,
  diffPricing,
  parseLockedGroups,
  planListing,
  planProfile,
  serializeLockedGroups,
  type PropagationListing,
  type PropagationMedia,
} from "./propagate";

const profile = (over: Partial<PricingProfile> = {}): PricingProfile => ({
  price: 2499,
  baseCostCents: 1000,
  sizeName: "Size",
  sizes: [
    { value: "S", priceCents: null, costCents: null },
    { value: "M", priceCents: null, costCents: null },
  ],
  colorName: "Color",
  colors: [
    { value: "White", shade: "light" },
    { value: "Black", shade: "dark" },
    { value: "Navy", shade: "dark" },
  ],
  cellOverrides: [],
  ...over,
});

/** Profilden uretilmis (esit) ilan. */
function listingFor(p: PricingProfile, inkTone = "any", over: Partial<PropagationListing> = {}): PropagationListing {
  const d = buildProfilePricing(p, inkTone);
  return {
    id: "l1",
    label: "HAL-0001",
    inkTone,
    price: d.priceCents,
    variations: d.variations.map((v) => ({
      propertyName: v.propertyName,
      value: v.value,
      price: v.priceCents,
      quantity: null,
      sku: null,
      isEnabled: true,
    })),
    priceMatrix: d.priceMatrix,
    images: [
      { id: "m1", url: "/m1", driveFileId: "dm1", source: "mockup", rank: 1 },
      { id: "m2", url: "/m2", driveFileId: "dm2", source: "mockup", rank: 2 },
    ],
    videoDriveFileId: null,
    lockedGroups: [],
    ...over,
  };
}

const media = (over: Partial<PropagationMedia> = {}): PropagationMedia => ({
  position: "after",
  photoDriveIds: [],
  videoDriveFileId: null,
  ...over,
});

test("fiyat degisimi: etkilenen hucreler ve ilan fiyati", () => {
  const old = profile();
  const l = listingFor(old);
  const d = diffPricing(profile({ price: 2699 }), l);
  assert.equal(d.changed, true);
  assert.equal(d.priceChanged, true);
  assert.equal(d.variationsChanged, false);
  assert.equal(d.desired.priceCents, 2699);
  assert.ok(d.desired.priceMatrix.every((e) => e.priceCents === 2699));
  assert.ok(d.lines.includes("Price $24.99 → $26.99"));
  assert.ok(d.lines.some((x) => x.startsWith("S/White $24.99 → $26.99")));
});

test("yalnizca bir hucre fiyati degisir", () => {
  const l = listingFor(profile());
  const d = diffPricing(profile({ cellOverrides: [{ size: "M", color: "Black", priceCents: 3099, costCents: null }] }), l);
  assert.equal(d.priceChanged, true);
  assert.equal(d.desired.priceCents, 2499);
  assert.deepEqual(d.lines, ["M/Black $24.99 → $30.99"]);
});

test("beden eklenince yeni varyasyonlar olusur", () => {
  const l = listingFor(profile());
  const next = profile({ sizes: [...profile().sizes, { value: "2XL", priceCents: 2999, costCents: null }] });
  const d = diffPricing(next, l);
  assert.equal(d.variationsChanged, true);
  assert.ok(d.lines.includes("+2XL"));
  assert.ok(d.desired.variations.some((v) => v.value === "2XL" && v.priceCents === 2999));
  assert.equal(d.desired.priceMatrix.length, 3 * 3);
  assert.equal(d.desired.priceMatrix.filter((e) => e.keys[0] === "2XL").every((e) => e.priceCents === 2999), true);
});

test("renk silinince varyasyonlar kalkar", () => {
  const l = listingFor(profile());
  const next = profile({ colors: profile().colors.filter((c) => c.value !== "Navy") });
  const d = diffPricing(next, l);
  assert.equal(d.variationsChanged, true);
  assert.deepEqual(d.lines, ["−Navy"]);
  assert.equal(d.desired.variations.some((v) => v.value === "Navy"), false);
  assert.equal(d.desired.priceMatrix.some((e) => e.keys.includes("Navy")), false);
});

test("acik murekkepli SKU renk listesi degisince yalnizca koyu renk alir", () => {
  const p = profile();
  const l = listingFor(p, "light"); // acik murekkep -> yalniz koyu renkler: Black, Navy
  assert.deepEqual(
    l.variations.filter((v) => v.propertyName === "Color").map((v) => v.value),
    ["Black", "Navy"],
  );
  const next = profile({
    colors: [...p.colors, { value: "Cream", shade: "light" }, { value: "Forest", shade: "dark" }],
  });
  const d = diffPricing(next, l);
  assert.deepEqual(d.lines, ["+Forest"]);
  const cols = d.desired.variations.filter((v) => v.propertyName === "Color").map((v) => v.value);
  assert.deepEqual(cols, ["Black", "Navy", "Forest"]);
});

test("SKU tonuna uyan renk kalmazsa uygulama engellenir", () => {
  const l = listingFor(profile(), "light");
  const next = profile({ colors: [{ value: "White", shade: "light" }] });
  const plan = planListing(next, media(), l);
  assert.equal(plan.pricing.diff.blockedReason !== null, true);
  assert.equal(plan.pricing.apply, false);
  assert.equal(plan.hasChanges, false);
  assert.equal(plan.blockedReasons.length, 1);
});

test("kilitli fiyat atlanir ama medya uygulanir", () => {
  const l = listingFor(profile(), "any", { lockedGroups: ["pricing"] });
  const plan = planListing(profile({ price: 2799 }), media({ photoDriveIds: ["fx1"] }), l);
  assert.equal(plan.pricing.locked, true);
  assert.equal(plan.pricing.apply, false);
  assert.equal(plan.pricing.skippedLocked, true);
  assert.equal(plan.media.apply, true);
  assert.equal(plan.hasChanges, true);
  assert.equal(plan.hasLockedSkip, true);
});

test("kilitli ama profille ayni deger: atlanan fark yok", () => {
  const l = listingFor(profile(), "any", { lockedGroups: ["pricing", "media"] });
  const plan = planListing(profile(), media(), l);
  assert.equal(plan.hasLockedSkip, false);
  assert.equal(plan.hasChanges, false);
});

test("sabit gorseller sonra: mockup sirasi korunur", () => {
  const l = listingFor(profile());
  const d = diffMedia(media({ photoDriveIds: ["f1", "f2"] }), l);
  assert.equal(d.photosChanged, true);
  assert.deepEqual(
    d.desiredImages.map((x) => (x.kind === "keep" ? x.id : `new:${x.driveFileId}`)),
    ["m1", "m2", "new:f1", "new:f2"],
  );
  assert.deepEqual(d.desiredImages.map((x) => x.rank), [1, 2, 3, 4]);
  assert.deepEqual(d.lines, ["+2 fixed images"]);
});

test("sabit gorseller once: onde yer alir, mockup sirasi korunur, eski sabit degisir", () => {
  const l = listingFor(profile(), "any", {
    images: [
      { id: "m1", url: "/m1", driveFileId: "dm1", source: "mockup", rank: 1 },
      { id: "m2", url: "/m2", driveFileId: "dm2", source: "mockup", rank: 2 },
      { id: "x1", url: "/x1", driveFileId: "old", source: "fixed", rank: 3 },
      { id: "x2", url: "/x2", driveFileId: "keep", source: "fixed", rank: 4 },
    ],
  });
  const d = diffMedia(media({ position: "before", photoDriveIds: ["keep", "new1"] }), l);
  assert.deepEqual(
    d.desiredImages.map((x) => (x.kind === "keep" ? x.id : `new:${x.driveFileId}`)),
    ["x2", "new:new1", "m1", "m2"],
  );
  assert.deepEqual(d.removeIds, ["x1"]);
  assert.deepEqual(d.lines, ["+1 fixed images", "−1 fixed images"]);
});

test("ayni sabit gorseller ama konum degisti: yalnizca yeniden siralama", () => {
  const l = listingFor(profile(), "any", {
    images: [
      { id: "m1", url: "/m1", driveFileId: "dm1", source: "mockup", rank: 1 },
      { id: "x1", url: "/x1", driveFileId: "f1", source: "fixed", rank: 2 },
    ],
  });
  const d = diffMedia(media({ position: "before", photoDriveIds: ["f1"] }), l);
  assert.equal(d.photosChanged, true);
  assert.deepEqual(d.removeIds, []);
  assert.deepEqual(d.desiredImages.map((x) => (x.kind === "keep" ? x.id : "new")), ["x1", "m1"]);
});

test("video eklenir / degisir / silinir", () => {
  const l = listingFor(profile());
  assert.deepEqual(diffMedia(media({ videoDriveFileId: "v1" }), l).lines, ["Video will be added"]);
  const withVideo = listingFor(profile(), "any", { videoDriveFileId: "v1" });
  assert.deepEqual(diffMedia(media({ videoDriveFileId: "v2" }), withVideo).lines, ["Video will change"]);
  const cleared = diffMedia(media({ videoDriveFileId: null }), withVideo);
  assert.deepEqual(cleared.lines, ["Video will be removed"]);
  assert.equal(cleared.desiredVideo, null);
  assert.equal(cleared.videoChanged, true);
  assert.equal(cleared.photosChanged, false);
});

test("20 gorsel siniri asilirsa engellenir", () => {
  const l = listingFor(profile(), "any", {
    images: Array.from({ length: 15 }, (_, i) => ({ id: `m${i}`, url: `/m${i}`, driveFileId: `d${i}`, source: "mockup", rank: i + 1 })),
  });
  const plan = planListing(profile(), media({ photoDriveIds: Array.from({ length: 6 }, (_, i) => `f${i}`) }), l);
  assert.equal(plan.media.apply, false);
  assert.equal(plan.blockedReasons.length, 1);
});

test("profille esitse degisiklik yok", () => {
  const p = profile();
  const l = listingFor(p, "any", {
    images: [
      { id: "m1", url: "/m1", driveFileId: "dm1", source: "mockup", rank: 1 },
      { id: "x1", url: "/x1", driveFileId: "f1", source: "fixed", rank: 2 },
    ],
    videoDriveFileId: "v1",
  });
  const plan = planListing(p, media({ photoDriveIds: ["f1"], videoDriveFileId: "v1" }), l);
  assert.equal(plan.hasChanges, false);
  assert.equal(plan.hasLockedSkip, false);
  assert.equal(plan.pricing.diff.changed, false);
  assert.equal(plan.media.diff.changed, false);
});

test("fiyatsiz varyasyon yerine acik yazilmis ilan fiyati fark sayilmaz (toplu duzenleme gidis-donusu)", () => {
  const p = profile();
  const l = listingFor(p);
  const filled = { ...l, variations: l.variations.map((v) => (v.propertyName === "Size" ? { ...v, price: l.price } : v)) };
  assert.equal(diffPricing(p, filled).changed, false);
});

test("ozet sayilari", () => {
  const p = profile({ price: 2699 });
  const a = listingFor(profile(), "any", { id: "a" });
  const b = listingFor(profile(), "any", { id: "b", lockedGroups: ["pricing"] });
  const c = listingFor(p, "any", { id: "c" });
  const { summary } = planProfile(p, media(), [a, b, c]);
  assert.equal(summary.linked, 3);
  assert.equal(summary.affected, 1);
  assert.equal(summary.priceListings, 1);
  assert.equal(summary.lockedSkipped, 1);
  assert.equal(summary.mediaListings, 0);
});

// --- Kilit tespiti -------------------------------------------------------------------------------

test("kilit: degismeyen gidis-donus kilit olusturmaz", () => {
  const l = listingFor(profile());
  const stored = {
    price: l.price,
    variations: l.variations,
    priceMatrix: l.priceMatrix,
    imageUrls: l.images.map((i) => i.url),
  };
  const incoming = {
    priceCents: l.price,
    // Toplu duzenleme fiyatsiz bedenleri ilan fiyatiyla doldurur ve grup sirasini degistirebilir
    variations: [...l.variations].reverse().map((v) => ({ ...v, price: v.propertyName === "Size" ? l.price : v.price })),
    imageUrls: l.images.map((i) => i.url),
  };
  // Ters sira grup ici sirayi da bozar; yalnizca grup sirasi degistirilmis hali kullan:
  const reorderedGroups = [...l.variations.filter((v) => v.propertyName === "Color"), ...l.variations.filter((v) => v.propertyName === "Size")];
  assert.deepEqual(detectManualEdits(stored, { ...incoming, variations: reorderedGroups }), []);
  assert.deepEqual(detectManualEdits(stored, { priceCents: l.price }), []);
});

test("kilit: fiyat, varyasyon fiyati, matris ve gorsel degisiklikleri", () => {
  const l = listingFor(profile());
  const stored = { price: l.price, variations: l.variations, priceMatrix: l.priceMatrix, imageUrls: l.images.map((i) => i.url) };
  assert.deepEqual(detectManualEdits(stored, { priceCents: l.price + 100 }), ["pricing"]);
  assert.deepEqual(
    detectManualEdits(stored, { variations: l.variations.map((v, i) => (i === 0 ? { ...v, price: 3000 } : v)) }),
    ["pricing"],
  );
  assert.deepEqual(detectManualEdits(stored, { variations: l.variations.slice(1) }), ["pricing"]);
  assert.deepEqual(detectManualEdits(stored, { priceMatrix: l.priceMatrix.map((e, i) => (i === 0 ? { ...e, priceCents: 1 } : e)) }), ["pricing"]);
  assert.deepEqual(detectManualEdits(stored, { imageUrls: ["/m2", "/m1"] }), ["media"]);
  assert.deepEqual(detectManualEdits(stored, { imageUrls: ["/m1"] }), ["media"]);
  assert.deepEqual(detectManualEdits(stored, { priceCents: l.price + 1, imageUrls: ["/z"] }), ["pricing", "media"]);
});

test("kilit listesi serilestirme", () => {
  assert.deepEqual(parseLockedGroups('["media","pricing","x"]'), ["pricing", "media"]);
  assert.deepEqual(parseLockedGroups("bozuk"), []);
  assert.equal(serializeLockedGroups(["media", "pricing"]), '["pricing","media"]');
});

// --- Fiyat kipi ve etkin/devre disi kombinasyonlar ---------------------------------------------

test("yayilim: kip degisimi Turkce satirla bildirilir ve kilitsiz ilana uygulanir", () => {
  const l = listingFor(profile());
  const same = diffPricing(profile(), l);
  assert.equal(same.changed, false);
  assert.equal(same.modeChanged, false);
  const d = diffPricing(profile({ priceVaryOn: "none" }), l);
  assert.equal(d.modeChanged, true);
  assert.equal(d.changed, true);
  assert.equal(d.priceChanged, true);
  assert.ok(d.lines.includes("Pricing mode: Auto → No change"));
  const l2 = listingFor(profile({ priceVaryOn: "none" }), "any", { priceVaryOn: "none" });
  const d2 = diffPricing(profile({ priceVaryOn: "size" }), l2);
  assert.ok(d2.lines.includes("Pricing mode: No change → By size"));
  assert.equal(planListing(profile({ priceVaryOn: "size" }), media(), l2).pricing.apply, true);
});

test("yayilim: etkin/devre disi sayisi degisimi bildirilir", () => {
  const l = listingFor(profile());
  const off = { size: "S", color: "Black", priceCents: null, costCents: null, enabled: false };
  const d = diffPricing(profile({ cellOverrides: [off] }), l);
  assert.equal(d.enabledChanged, true);
  assert.equal(d.priceChanged, true);
  assert.ok(d.lines.includes("Active combinations 6 → 5"));
  assert.equal(d.desired.priceMatrix.filter((e) => e.enabled === false).length, 1);
  // Ayni sayida ama farkli kombinasyon
  const l2 = listingFor(profile({ cellOverrides: [off] }));
  const d2 = diffPricing(profile({ cellOverrides: [{ ...off, size: "M" }] }), l2);
  assert.ok(d2.lines.includes("Availability changes for 2 combinations"));
  // Hicbiri etkin degilse engellenir
  const all = profile().sizes.flatMap((s) => profile().colors.map((c) => ({ size: s.value, color: c.value, priceCents: null, costCents: null, enabled: false })));
  const blocked = planListing(profile({ cellOverrides: all }), media(), l);
  assert.equal(blocked.pricing.apply, false);
  assert.equal(blocked.blockedReasons.length, 1);
});

test("yayilim: kilitli ilanda kip/etkin degisimi atlanir", () => {
  const l = listingFor(profile(), "any", { lockedGroups: ["pricing"] });
  const plan = planListing(profile({ priceVaryOn: "both", cellOverrides: [{ size: "S", color: "Black", priceCents: null, costCents: null, enabled: false }] }), media(), l);
  assert.equal(plan.pricing.apply, false);
  assert.equal(plan.pricing.skippedLocked, true);
  assert.equal(plan.hasLockedSkip, true);
});

test("kilit: kip ve etkin degisikligi fiyat grubunu kilitler; degismeyen/ayni-cikarim kilitlemez", () => {
  const l = listingFor(profile());
  const stored = { price: l.price, variations: l.variations, priceMatrix: l.priceMatrix, imageUrls: l.images.map((i) => i.url) };
  // Kayitli kip yok: matristen cikarilan "none" ile ayni sey acikca yazilirsa kilit yok
  assert.deepEqual(detectManualEdits(stored, { priceVaryOn: "none" }), []);
  assert.deepEqual(detectManualEdits(stored, { priceVaryOn: null }), []);
  assert.deepEqual(detectManualEdits(stored, { priceVaryOn: "size" }), ["pricing"]);
  assert.deepEqual(detectManualEdits({ ...stored, priceVaryOn: "size" }, { priceVaryOn: "size" }), []);
  assert.deepEqual(detectManualEdits({ ...stored, priceVaryOn: "size" }, { priceVaryOn: "both" }), ["pricing"]);
  // enabled degisimi
  assert.deepEqual(
    detectManualEdits(stored, { priceMatrix: l.priceMatrix.map((e, i) => (i === 0 ? { ...e, enabled: false } : e)) }),
    ["pricing"],
  );
  assert.deepEqual(detectManualEdits(stored, { priceMatrix: l.priceMatrix.map((e) => ({ ...e, enabled: true })) }), []);
});

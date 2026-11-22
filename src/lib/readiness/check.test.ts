// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/readiness/check.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ListingDTO } from "@/lib/listing-types";
import type { ListingDefaults } from "@/lib/settings";
import { checkListingReadiness, readinessLabel, type ReadinessContext } from "./check";

const DEFAULTS: ListingDefaults = {
  shippingProfileId: "11",
  returnPolicyId: "22",
  readinessStateId: "33",
  productionPartnerIds: [],
  taxonomyId: 1063,
  whoMade: "i_did",
  whenMade: "made_to_order",
};
const CTX: ReadinessContext = { defaults: DEFAULTS };

const LONG_DESC = "Soft garment-dyed tee with a vintage print. ".repeat(8);
const TAGS = Array.from({ length: 13 }, (_, i) => `tag number ${i}`);

function img(i: number) {
  return { id: `i${i}`, url: `https://example.com/${i}.jpg`, etsyImageId: null, rank: i + 1, altText: null, driveFileId: null, source: "url", colorValue: null };
}
function variation(id: string, propertyName: string, value: string, isEnabled = true) {
  return { id, propertyName, value, price: null, quantity: null, sku: null, isEnabled };
}

/** Hazır (hatasız, uyarısız) ilan */
function good(over: Partial<ListingDTO> = {}): ListingDTO {
  return {
    id: "L1",
    etsyListingId: null,
    adsEnabled: false,
    etsyMissingAt: null,
    origin: "app",
    title: "Vintage Retro Halloween Pumpkin Graphic Tee Comfort Colors",
    description: LONG_DESC,
    price: 2499,
    currencyCode: "USD",
    quantity: 10,
    sku: "HAL-0001-CC1",
    tags: TAGS,
    materials: ["cotton"],
    taxonomyId: 1063,
    whoMade: "i_did",
    whenMade: "made_to_order",
    isSupply: false,
    isDigital: false,
    productionPartnerIds: [],
    shippingProfileId: "1",
    returnPolicyId: "2",
    readinessStateId: "3",
    personalization: [],
    styles: [],
    itemWeight: null,
    itemLength: null,
    itemWidth: null,
    itemHeight: null,
    itemWeightUnit: null,
    itemDimensionsUnit: null,
    shouldAutoRenew: null,
    isTaxable: null,
    attributes: [],
    priceMatrix: [],
    priceVaryOn: null,
    profileId: "P1",
    sectionId: null,
    skuId: null,
    state: "draft",
    videoDriveFileId: null,
    lockedGroups: [],
    syncStatus: "local",
    syncError: null,
    lastSyncedAt: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    images: [0, 1, 2, 3, 4].map(img),
    variations: [],
    ...over,
  } as ListingDTO;
}

const ids = (r: ReturnType<typeof checkListingReadiness>, level?: "error" | "warn") =>
  r.items.filter((i) => !level || i.level === level).map((i) => i.id);

test("her şeyi tam ilan: hazır, hata ve uyarı yok", () => {
  const r = checkListingReadiness(good(), CTX);
  assert.deepEqual(r.items, []);
  assert.equal(r.ready, true);
  assert.equal(r.errors, 0);
  assert.equal(r.warnings, 0);
  assert.equal(readinessLabel(r), "ready");
});

test("içe aktarılan ilan: kontrol uygulanmaz", () => {
  const r = checkListingReadiness(good({ origin: "imported", images: [], title: "" }), CTX);
  assert.equal(r.applicable, false);
  assert.deepEqual(r.items, []);
  assert.equal(readinessLabel(r), "none");
});

test("hata: görsel yok", () => {
  const r = checkListingReadiness(good({ images: [] }), CTX);
  assert.deepEqual(ids(r, "error"), ["images_none"]);
  assert.equal(r.ready, false);
  assert.ok(!ids(r).includes("images_few"), "görselsizde 'az görsel' uyarısı çıkmaz");
});

test("hata: başlık boş / 140'tan uzun", () => {
  const empty = checkListingReadiness(good({ title: "  " }), CTX);
  assert.ok(ids(empty, "error").includes("title"));
  assert.ok(!ids(empty, "warn").includes("title_short"));
  const long = checkListingReadiness(good({ title: "a".repeat(141) }), CTX);
  const t = long.items.find((i) => i.id === "title");
  assert.ok(t && t.level === "error" && /140/.test(t.message));
  const ok140 = checkListingReadiness(good({ title: "a".repeat(140) }), CTX);
  assert.ok(!ids(ok140).includes("title"));
});

test("hata: açıklama boş", () => {
  const r = checkListingReadiness(good({ description: " " }), CTX);
  assert.deepEqual(ids(r, "error"), ["description"]);
  assert.ok(!ids(r).includes("description_short"));
});

test("hata: fiyat eksik ya da Etsy sınırı dışında", () => {
  for (const price of [0, 19, 5_000_001]) {
    const r = checkListingReadiness(good({ price }), CTX);
    assert.ok(ids(r, "error").includes("price"), `price=${price}`);
  }
  assert.ok(!ids(checkListingReadiness(good({ price: 20 }), CTX)).includes("price"));
  assert.ok(!ids(checkListingReadiness(good({ price: 5_000_000 }), CTX)).includes("price"));
});

test("hata: etkin kombinasyon yok", () => {
  const variations = [variation("v1", "Size", "S", false), variation("v2", "Size", "M", false)];
  const r = checkListingReadiness(good({ variations }), CTX);
  assert.ok(ids(r, "error").includes("no_combo"));
  const ok = checkListingReadiness(good({ variations: [variation("v1", "Size", "S"), variation("v2", "Size", "M", false)] }), CTX);
  assert.ok(!ids(ok).includes("no_combo"));
  // Fiyat matrisinde hepsi kapalı
  const matrixOff = checkListingReadiness(
    good({
      variations: [variation("v1", "Size", "S")],
      priceMatrix: [{ keys: ["S"], priceCents: 2500, enabled: false }],
    }),
    CTX,
  );
  assert.ok(ids(matrixOff, "error").includes("no_combo"));
});

test("hata: kategori eksik (varsayılan da yoksa); varsayılan varsa geçer", () => {
  const none = checkListingReadiness(good({ taxonomyId: null }), { defaults: { ...DEFAULTS, taxonomyId: null } });
  assert.deepEqual(ids(none, "error"), ["taxonomy"]);
  assert.equal(none.items[0].fix?.href, "/settings");
  const viaDefault = checkListingReadiness(good({ taxonomyId: null }), CTX);
  assert.ok(!ids(viaDefault).includes("taxonomy"));
});

test("hata: kargo / iade / hazırlık süresi (varsayılanlardan sonra)", () => {
  const empty: ListingDefaults = { ...DEFAULTS, shippingProfileId: null, returnPolicyId: null, readinessStateId: null };
  const l = good({ shippingProfileId: null, returnPolicyId: null, readinessStateId: null });
  assert.deepEqual(ids(checkListingReadiness(l, { defaults: empty }), "error"), ["shipping", "returns", "readiness_state"]);
  assert.deepEqual(ids(checkListingReadiness(l, CTX), "error"), []);
  // Yalnızca ilanın kendi değeri olunca da geçer
  const own = good({ shippingProfileId: "5", returnPolicyId: "6", readinessStateId: "7" });
  assert.deepEqual(ids(checkListingReadiness(own, { defaults: empty }), "error"), []);
  // Dijital ürün kargo gerektirmez
  assert.deepEqual(ids(checkListingReadiness({ ...l, isDigital: true }, { defaults: empty }), "error"), []);
});

test("hata: kişiselleştirme geçersiz", () => {
  const bad = { type: "text_input", text: "", instructions: "", required: true, options: [], maxChars: 5000 };
  const r = checkListingReadiness(good({ personalization: [bad] as unknown as ListingDTO["personalization"] }), CTX);
  assert.ok(ids(r, "error").includes("personalization"));
  const fine = { type: "text_input", text: "Name", instructions: "Enter name", required: true, options: [], maxChars: 20 };
  const ok = checkListingReadiness(good({ personalization: [fine] as unknown as ListingDTO["personalization"] }), CTX);
  assert.ok(!ids(ok).includes("personalization"), JSON.stringify(ok.items));
});

test("hata: etiket 20 karakterden uzun / 13'ten fazla", () => {
  const longTag = checkListingReadiness(good({ tags: [...TAGS.slice(0, 12), "x".repeat(21)] }), CTX);
  assert.ok(ids(longTag, "error").includes("tags"));
  assert.ok(!ids(longTag).includes("tags_few"));
  const many = checkListingReadiness(good({ tags: [...TAGS, "one more tag"] }), CTX);
  assert.ok(ids(many, "error").includes("tags"));
  const exact20 = checkListingReadiness(good({ tags: [...TAGS.slice(0, 12), "x".repeat(20)] }), CTX);
  assert.ok(!ids(exact20).includes("tags"));
});

test("hata: gönderimin diğer doğrulamaları (ör. varyasyon fiyatı sınır dışı) 'etsy_N' olarak gelir, yinelenmez", () => {
  const l = good({ variations: [{ ...variation("v1", "Size", "S"), price: 5 }] });
  const r = checkListingReadiness(l, CTX);
  const other = r.items.filter((i) => i.id.startsWith("etsy_"));
  assert.ok(other.length >= 1);
  assert.equal(new Set(r.items.map((i) => i.message)).size, r.items.length, "mesajlar tekrarlanmaz");
});

test("hatalar uyarılardan önce sıralanır; her hatalı öğede düzeltme bağlantısı var", () => {
  const r = checkListingReadiness(good({ images: [], tags: [], materials: [], profileId: null }), CTX);
  const levels = r.items.map((i) => i.level);
  assert.deepEqual(levels, [...levels].sort((a, b) => (a === b ? 0 : a === "error" ? -1 : 1)));
  for (const i of r.items.filter((x) => x.level === "error")) assert.ok(i.fix?.href, i.id);
  assert.equal(readinessLabel(r), "errors");
});

test("uyarı: 13'ten az etiket", () => {
  const r = checkListingReadiness(good({ tags: TAGS.slice(0, 5) }), CTX);
  assert.deepEqual(ids(r), ["tags_few"]);
  assert.equal(r.items[0].level, "warn");
  assert.equal(r.ready, true);
  assert.equal(readinessLabel(r), "warnings");
});

test("uyarı: 5'ten az görsel (4 var → uyarı, 5 → yok)", () => {
  assert.deepEqual(ids(checkListingReadiness(good({ images: [0, 1, 2, 3].map(img) }), CTX)), ["images_few"]);
  assert.deepEqual(ids(checkListingReadiness(good({ images: [0, 1, 2, 3, 4].map(img) }), CTX)), []);
});

test("uyarı: başlık ~40 karakterden kısa (çözülmüş şablon metni üzerinden)", () => {
  assert.deepEqual(ids(checkListingReadiness(good({ title: "Short Title" }), CTX)), ["title_short"]);
  // Şablon kodu çözülünce uzayan başlık uyarı vermez
  const tpl = good({ title: "{sku}" });
  const short = checkListingReadiness(tpl, { defaults: DEFAULTS, template: { skuCode: "HAL-0001" } });
  assert.ok(ids(short).includes("title_short"));
  const long = checkListingReadiness(tpl, { defaults: DEFAULTS, template: { skuCode: "A very long design title for this vintage retro halloween tee" } });
  assert.ok(!ids(long).includes("title_short"));
});

test("uyarı: açıklama ~200 karakterden kısa (şablon çözümünden sonra)", () => {
  assert.deepEqual(ids(checkListingReadiness(good({ description: "Too short." }), CTX)), ["description_short"]);
  const withCode = good({ description: "{sku} " });
  assert.ok(ids(checkListingReadiness(withCode, { defaults: DEFAULTS, template: { skuCode: "X" } })).includes("description_short"));
});

test("uyarı: malzeme yok, profile bağlı değil", () => {
  assert.deepEqual(ids(checkListingReadiness(good({ materials: [] }), CTX)), ["materials"]);
  assert.deepEqual(ids(checkListingReadiness(good({ profileId: null }), CTX)), ["no_profile"]);
});

test("uyarı: bilinmeyen şablon kodu", () => {
  const r = checkListingReadiness(good({ description: `${LONG_DESC} {nonsense_code}` }), CTX);
  assert.ok(ids(r, "warn").includes("template"));
  assert.equal(r.ready, true);
});

test("uyarı: etkin renkler için mockup eksik (yalnızca bağlam verilmişse)", () => {
  const variations = [variation("v1", "Color", "Black"), variation("v2", "Color", "White"), variation("v3", "Color", "Navy", false)];
  const l = good({ variations });
  assert.ok(!ids(checkListingReadiness(l, CTX)).includes("mockups_missing"), "bağlam yoksa uyarı yok");
  const partial = checkListingReadiness(l, { ...CTX, mockupColors: ["black"] });
  const w = partial.items.find((i) => i.id === "mockups_missing");
  assert.ok(w && w.level === "warn" && /White/.test(w.message) && !/Navy/.test(w.message));
  assert.ok(!ids(checkListingReadiness(l, { ...CTX, mockupColors: ["Black", "White"] })).includes("mockups_missing"));
  // Özel renk özelliği adı
  const custom = good({ variations: [variation("v1", "Colour", "Red")] });
  assert.ok(ids(checkListingReadiness(custom, { ...CTX, mockupColors: [], colorName: "Colour" })).includes("mockups_missing"));
});

test("Ads kapalı olması hiçbir öğe üretmez", () => {
  assert.deepEqual(checkListingReadiness(good({ adsEnabled: false }), CTX).items, []);
});

test("çoklu sorun: sayılar doğru", () => {
  const r = checkListingReadiness(good({ images: [], description: "", tags: [], materials: [], taxonomyId: null }), { defaults: { ...DEFAULTS, taxonomyId: null } });
  assert.equal(r.errors, ids(r, "error").length);
  assert.equal(r.warnings, ids(r, "warn").length);
  assert.ok(r.errors >= 3);
});

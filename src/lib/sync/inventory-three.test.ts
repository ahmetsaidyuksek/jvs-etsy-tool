// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sync/inventory-three.test.ts
// Üçüncü varyasyon: envanter gövdesi, *_on_property kuralı, ürün sınırı, max_variations_supported, okuyucular.
import assert from "node:assert/strict";
import { test } from "node:test";
import { req } from "@/lib/etsy/requests";
import { classifyEtsyWritePath } from "@/lib/etsy/ownership-core";
import type { ListingDTO, PriceMatrixEntry, PriceVaryOn } from "@/lib/listing-types";
import { buildProfilePricing, profileModel } from "@/lib/profiles/build-listing";
import { parseVariations } from "@/lib/sales/parse";
import { buildTemplateContext, resolveTemplate } from "@/lib/templates/listing-template";
import { variationsInputSchema, inputToModel } from "@/lib/variations/schema";
import { buildInventory, CUSTOM_PROPERTY_IDS, inventoryProductCap, inventoryVariationCount, normalizeOnProperty } from "./inventory";
import { resolveListing } from "./payload";

const P = ["Size", "Color", "Style"] as const;
const V = [["S", "M"], ["Black", "White"], ["Plain", "Fancy"]];

function listing(over: { mode?: PriceVaryOn | null; price: (k: string[]) => number; qtyOn?: number }): ListingDTO {
  const combos = V[0].flatMap((a) => V[1].flatMap((b) => V[2].map((c) => [a, b, c])));
  const matrix: PriceMatrixEntry[] = combos.map((k) => ({ keys: k, priceCents: over.price(k) }));
  const variations = P.flatMap((name, pi) =>
    V[pi].map((value, i) => ({ id: `${pi}${i}`, propertyName: name, value, price: null, quantity: over.qtyOn === pi ? 5 + i : null, sku: null, isEnabled: true })),
  );
  return { price: 2000, quantity: 5, sku: "SKU1", priceMatrix: matrix, priceVaryOn: over.mode ?? null, variations, origin: "app" } as unknown as ListingDTO;
}

test("özellik kimlikleri: 513, 514, 516", () => {
  assert.deepEqual([...CUSTOM_PROPERTY_IDS], [513, 514, 516]);
});

test("3 varyasyon: 8 ürün, her ürünün 3 property_values'u (513/514/516, sırayla)", () => {
  const inv = buildInventory(listing({ mode: "none", price: () => 2000 }), 77);
  assert.equal(inv.products.length, 8);
  assert.deepEqual(inv.products[0].property_values.map((p) => [p.property_id, p.property_name, p.values[0]]), [
    [513, "Size", "S"],
    [514, "Color", "Black"],
    [516, "Style", "Plain"],
  ]);
  assert.deepEqual(inv.products[7].property_values.map((p) => p.values[0]), ["M", "White", "Fancy"]);
  assert.equal(inventoryVariationCount(inv), 3);
  assert.deepEqual(inv.price_on_property, []);
  assert.deepEqual(inv.readiness_state_on_property, []);
});

test("fiyat kipi: tek varyasyon -> [id]; all -> uç kimlik; 'variation:2' -> [516]", () => {
  const byStyle = (k: string[]) => (k[2] === "Plain" ? 2000 : 2600);
  assert.deepEqual(buildInventory(listing({ mode: "variation:2", price: byStyle }), 77).price_on_property, [516]);
  const bySize = (k: string[]) => (k[0] === "S" ? 2000 : 2500);
  assert.deepEqual(buildInventory(listing({ mode: "size", price: bySize }), 77).price_on_property, [513]);
  const byColor = (k: string[]) => (k[1] === "Black" ? 2000 : 2300);
  assert.deepEqual(buildInventory(listing({ mode: "color", price: byColor }), 77).price_on_property, [514]);
  const any = (k: string[]) => bySize(k) + byStyle(k);
  assert.deepEqual(buildInventory(listing({ mode: "both", price: any }), 77).price_on_property, [513, 514, 516]);
});

test("fiyat kipi tutarsızsa SyncError (variation:2 iken fiyat başka varyasyona bağlı)", () => {
  assert.throws(() => buildInventory(listing({ mode: "variation:2", price: (k) => (k[0] === "S" ? 2000 : 2500) }), 77), /tutarsız/);
});

test("kip yokken (eski) çıkarım: fiyat 2 özelliğe bağlıysa Etsy 2'yi reddeder -> TÜM özellikler", () => {
  const inv = buildInventory(listing({ mode: null, price: (k) => (k[0] === "S" ? 2000 : 2500) + (k[2] === "Plain" ? 0 : 300) }), 77);
  assert.deepEqual(inv.price_on_property, [513, 514, 516]);
  const one = buildInventory(listing({ mode: null, price: (k) => (k[1] === "Black" ? 2000 : 2300) }), 77);
  assert.deepEqual(one.price_on_property, [514]);
});

test("normalizeOnProperty: 3 özellikte 2 -> hepsi; 1 ve 0 korunur; biri tam ise diğerleri de tam", () => {
  const all = [513, 514, 516];
  assert.deepEqual(normalizeOnProperty([[513, 514], [], [514]], all), [all, [], [514]]);
  assert.deepEqual(normalizeOnProperty([[513], [514], []], all), [[513], [514], []]);
  assert.deepEqual(normalizeOnProperty([all, [514], []], all), [all, all, []]);
  // 2 özellikte 1 geçerlidir
  assert.deepEqual(normalizeOnProperty([[513], [], []], [513, 514]), [[513], [], []]);
});

test("adet/SKU yalnız bir özelliğe bağlı olabilir; iki özellik -> tümü", () => {
  const inv = buildInventory(listing({ mode: "none", price: () => 2000, qtyOn: 2 }), 77);
  assert.deepEqual(inv.quantity_on_property, [516]);
});

test("ürün sınırı: 3 varyasyonda 2500; *_on_property tümünü içeriyorsa 400", () => {
  const inv = buildInventory(listing({ mode: "size", price: (k) => (k[0] === "S" ? 2000 : 2500) }), 77);
  assert.equal(inventoryProductCap(inv), 2500);
  const all = buildInventory(listing({ mode: "both", price: (k) => (k[0] === "S" ? 2000 : 2500) + (k[2] === "Plain" ? 0 : 1) }), 77);
  assert.equal(inventoryProductCap(all), 400);
  const two = { ...inv, products: inv.products.map((p) => ({ ...p, property_values: p.property_values.slice(0, 2) })) };
  assert.equal(inventoryProductCap(two), 400);
});

const defaults = {
  taxonomyId: 1,
  shippingProfileId: "1",
  returnPolicyId: "1",
  readinessStateId: "1",
  whoMade: "i_did",
  whenMade: "made_to_order",
  productionPartnerIds: [],
} as never;

function bigListing(n: number, mode: PriceVaryOn): ListingDTO {
  const vals = (p: string) => Array.from({ length: n }, (_, i) => `${p}${i}`);
  const variations = ["A", "B", "C"].flatMap((name) => vals(name).map((value, i) => ({ id: `${name}${i}`, propertyName: name, value, price: null, quantity: null, sku: null, isEnabled: true })));
  return {
    title: "T", description: "d", price: 2000, quantity: 5, sku: "S", priceMatrix: [], priceVaryOn: mode, variations, images: [], personalization: [],
    tags: [], materials: [], styles: [], attributes: [], productionPartnerIds: [], origin: "app", isDigital: false, whoMade: "i_did", whenMade: "made_to_order", isSupply: false,
  } as unknown as ListingDTO;
}

test("resolveListing: 3 varyasyon kabul; 2500 (kip tek varyasyon) ve 400 (kip all) sınırları uygulanır", () => {
  const ok = resolveListing(bigListing(13, "none"), { defaults }); // 2197
  assert.equal(ok.inventory?.products.length, 2197);
  assert.ok(!ok.errors.some((e) => /ürün sayısı/.test(e)), ok.errors.join("|"));
  const over = resolveListing(bigListing(14, "none"), { defaults }); // 2744
  assert.ok(over.errors.some((e) => /en fazla 2500/.test(e)));
  const all = resolveListing(bigListing(8, "both"), { defaults }); // 512, fiyat tümüne bağlı
  assert.ok(all.errors.some((e) => /en fazla 400/.test(e)));
  const four = bigListing(2, "none");
  four.variations.push({ id: "x", propertyName: "D", value: "d", price: null, quantity: null, sku: null, isEnabled: true } as never);
  assert.ok(resolveListing(four, { defaults }).errors.some((e) => /en fazla 3 varyasyon/.test(e)));
});

test("istek: 3 varyasyonlu envanter max_variations_supported=3 ile; <=2 varyasyonda parametre YOK; yol/sahiplik sınıflaması aynı", () => {
  const three = buildInventory(listing({ mode: "none", price: () => 2000 }), 77);
  const spec = req.updateListingInventory(123, three);
  assert.deepEqual(spec.query, { max_variations_supported: "3" });
  assert.equal(spec.path, "/listings/123/inventory");
  assert.equal(spec.method, "PUT");
  const two = { ...three, products: three.products.map((p) => ({ ...p, property_values: p.property_values.slice(0, 2) })) };
  assert.equal(req.updateListingInventory(123, two).query, undefined);
  const none = { ...three, products: [{ ...three.products[0], property_values: [] }] };
  assert.equal(req.updateListingInventory(123, none).query, undefined);
  // sahiplik kilidi yol bazlıdır: envanter yolu hâlâ ilana çözülür (içe aktarılan ilan reddedilir, bkz. third-variation.test.ts)
  assert.deepEqual(classifyEtsyWritePath("PUT", spec.path), { kind: "listing", id: "123" });
});

test("profil -> ilan: 3 varyasyonlu profil 3 anahtarlı matris ve varyasyon satırları üretir; mürekkep tonu renk varyasyonuyla", () => {
  const model = inputToModel(
    variationsInputSchema.parse({
      variations: [
        { name: "Size", values: [{ value: "S" }, { value: "M", price: 25 }] },
        { name: "Color", isColor: true, values: [{ value: "Black", shade: "dark" }, { value: "White", shade: "light" }] },
        { name: "Style", values: [{ value: "Plain" }, { value: "Fancy" }] },
      ],
      priceMode: "variation:0",
      combos: [{ keys: ["M", "White", "Fancy"], enabled: false }],
    }),
  );
  const profile = { price: 2000, baseCostCents: null, sizeName: "Size", sizes: [], colorName: "Color", colors: [], cellOverrides: [], variationModel: model };
  const any = buildProfilePricing(profile, "any");
  assert.equal(any.priceMatrix.length, 8);
  assert.deepEqual(any.priceMatrix[0].keys, ["S", "Black", "Plain"]);
  assert.equal(any.priceMatrix.find((e) => e.keys.join() === "M,Black,Plain")?.priceCents, 2500);
  assert.equal(any.priceMatrix.find((e) => e.keys.join() === "M,White,Fancy")?.enabled, false);
  assert.equal(any.priceVaryOn, "size");
  assert.equal(any.variations.length, 6);
  // açık mürekkep -> yalnız koyu renk
  const light = buildProfilePricing(profile, "light");
  assert.equal(light.priceMatrix.length, 4);
  assert.ok(light.priceMatrix.every((e) => e.keys[1] === "Black"));
  assert.equal(light.colorCount, 1);
  assert.equal(profileModel(profile), model);
  // variation:2 -> eski ada ("variation:2") çevrilir
  assert.equal(buildProfilePricing({ ...profile, variationModel: { ...model, priceMode: "variation:2" } }, "any").priceVaryOn, "variation:2");
});

test("okuyucular: satış varyasyon ayrıştırıcısı 3 varyasyonu işler (3. bilinen ad kişiselleştirmeye karışmaz)", () => {
  const vars = [
    { formatted_name: "Size", formatted_value: "M" },
    { formatted_name: "Color", formatted_value: "Black" },
    { formatted_name: "Style", formatted_value: "Fancy" },
  ];
  const withHint = parseVariations(vars, { sizeName: "Size", colorName: "Color", otherNames: ["Style"] });
  assert.equal(withHint.size, "M");
  assert.equal(withHint.color, "Black");
  assert.equal(withHint.personalization, null);
  // ipucu yoksa eski davranış: bilinmeyen ad kişiselleştirme notu olur
  assert.equal(parseVariations(vars).personalization, "Style: Fancy");
});

test("şablon: {variations} tüm varyasyonları, {sizes}/{colors} aynen çalışır", () => {
  const l = listing({ mode: "none", price: () => 2000 });
  const ctx = buildTemplateContext({ title: "t", price: 2000, variations: l.variations, priceMatrix: l.priceMatrix });
  assert.equal(resolveTemplate("{variations}", { ...ctx, title: "" }).text, "Size: S, M; Color: Black, White; Style: Plain, Fancy");
  assert.equal(resolveTemplate("{sizes} / {colors}", { ...ctx, title: "" }).text, "S, M / Black, White");
});

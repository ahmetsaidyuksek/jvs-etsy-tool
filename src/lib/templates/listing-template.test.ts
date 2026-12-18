// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/templates/listing-template.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  buildTemplateContext,
  extractCodes,
  resolveListingTexts,
  resolveTemplate,
  validateTitleTemplate,
  type TemplateListingData,
} from "./listing-template";

const data: TemplateListingData = {
  title: "Retro Tee",
  price: 2998,
  variations: [
    { propertyName: "Size", value: "S", isEnabled: true },
    { propertyName: "Size", value: "M", isEnabled: true },
    { propertyName: "Size", value: "L", isEnabled: true },
    { propertyName: "Color", value: "Black", isEnabled: true },
    { propertyName: "Color", value: "White", isEnabled: true },
    { propertyName: "Color", value: "Navy", isEnabled: false },
  ],
  priceMatrix: [
    { keys: ["S", "Black"], priceCents: 2998 },
    { keys: ["S", "White"], priceCents: 3198 },
    { keys: ["M", "Black"], priceCents: 3298 },
    { keys: ["M", "White"], priceCents: 3298, enabled: false },
    { keys: ["L", "Black"], priceCents: 3498, enabled: false },
    { keys: ["L", "White"], priceCents: 3498, enabled: false },
  ],
};
const extra = { skuCode: "CHR-0005", sectionName: "Halloween", designCount: 3 };
const ctx = buildTemplateContext(data, extra);

describe("şablon kodları", () => {
  test("tüm kodlar çözülür", () => {
    const r = resolveTemplate("{title}|{sku}|{design}|{section}|{designs}|{colors}|{sizes}|{price}|{min_price}", ctx);
    assert.equal(r.text, "Retro Tee|CHR-0005|CHR-0005|Halloween|3|Black, White|S, M|$29.98|$29.98");
    assert.deepEqual(r.unknown, []);
  });
  test("büyük/küçük harf duyarsız", () => {
    assert.equal(resolveTemplate("{SKU} {Design} {MIN_PRICE}", ctx).text, "CHR-0005 CHR-0005 $29.98");
  });
  test("bilinmeyen kod aynen kalır ve raporlanır", () => {
    const r = resolveTemplate("a {foo} b {FOO} {sku}", ctx);
    assert.equal(r.text, "a {foo} b {FOO} CHR-0005");
    assert.deepEqual(r.unknown, ["{foo}"]);
  });
  test("kod olmayan süslü parantezler dokunulmaz", () => {
    const r = resolveTemplate("{ } {1} {a b} {}", ctx);
    assert.equal(r.text, "{ } {1} {a b} {}");
    assert.deepEqual(r.unknown, []);
  });
  test("extractCodes", () => {
    assert.deepEqual(extractCodes("{Sku} {sku} {x_y} {}"), ["sku", "x_y"]);
  });
  test("kapalı kombinasyonlar renk/beden/min fiyattan çıkar", () => {
    // Navy kapalı değer; L bedeninin tüm kombinasyonları kapalı; M/White kapalı
    assert.deepEqual(ctx.colors, ["Black", "White"]);
    assert.deepEqual(ctx.sizes, ["S", "M"]);
    const cheaper = buildTemplateContext({
      ...data,
      priceMatrix: data.priceMatrix.map((m) => (m.keys[0] === "S" && m.keys[1] === "Black" ? { ...m, enabled: false } : m)),
    });
    assert.equal(cheaper.minPriceCents, 3198);
    assert.deepEqual(cheaper.colors, ["Black", "White"]); // Black hâlâ M/Black ile açık
  });
  test("min_price: matris yoksa varyasyon fiyatı, o da yoksa ilan fiyatı", () => {
    const c = buildTemplateContext({
      title: "t",
      price: 2500,
      variations: [{ propertyName: "Size", value: "S", price: 1800 }, { propertyName: "Size", value: "M" }],
      priceMatrix: [],
    });
    assert.equal(c.minPriceCents, 1800);
    assert.deepEqual(c.sizes, ["S", "M"]);
    assert.deepEqual(c.colors, []);
    const none = buildTemplateContext({ title: "t", price: 2500, variations: [], priceMatrix: [] });
    assert.equal(none.minPriceCents, 2500);
    assert.equal(resolveTemplate("{price}", none).text, "$25.00");
  });
  test("eksik veri boş çözülür ve empty'ye yazılır", () => {
    const r = resolveTemplate("[{section}] [{designs}]", buildTemplateContext(data));
    assert.equal(r.text, "[] []");
    assert.deepEqual(r.empty, ["{section}", "{designs}"]);
  });
  test("{title} başlıkta reddedilir; başka kodlar serbest", () => {
    assert.equal(validateTitleTemplate("Hello {Title}"), "{title} cannot be used in the title");
    assert.equal(validateTitleTemplate("Hello {sku}"), null);
  });
  test("resolveListingTexts: açıklamadaki {title} çözülmüş başlığı verir", () => {
    const r = resolveListingTexts({ ...data, title: "Tee {sku}", description: "About {title}" }, extra);
    assert.equal(r.title, "Tee CHR-0005");
    assert.equal(r.description, "About Tee CHR-0005");
    const bad = resolveListingTexts({ ...data, title: "Tee {title}", description: "x" }, extra);
    assert.equal(bad.titleError, "{title} cannot be used in the title");
  });
});

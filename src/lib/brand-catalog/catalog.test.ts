// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/brand-catalog/catalog.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { profileInputSchema } from "@/lib/profiles/types";
import { buildTemplateContext, resolveTemplate, TEMPLATE_CODES, type TemplateListingData } from "@/lib/templates/listing-template";
import {
  brandLabel,
  careText,
  catalogTemplateValues,
  chartSizes,
  compareColors,
  etsyColorName,
  fabricText,
  findStyle,
  formatCm,
  formatInches,
  isCatalogStyleKey,
  normalizeColorName,
  parseSizeChartText,
  registerCatalogModels,
  sizeChartText,
  sizeChartToText,
} from "./catalog";
import { CATALOG_DEFAULT_PRICE, buildCatalogProfileInput, buildCatalogVariations, catalogDescriptionTemplate, catalogProfileName, maxColorsFor } from "./profile-builder";
import type { CatalogColor, CatalogStyle } from "./types";

const chartRows = (text: string) => text.split("\n").filter((l) => /^[A-Z0-9]+: Width/.test(l));

/** Testler icin ornek model (gercek modeller veritabanindadir, kullanici ekler). */
const CC: CatalogStyle = {
  key: "m_cc1717",
  categoryId: "cat1",
  category: "Giyim",
  brandId: "b1",
  brand: "Comfort Colors",
  style: "1717",
  name: "Heavyweight Adult Tee",
  kind: "T-Shirt",
  ageGroup: "adult",
  audience: ["Unisex"],
  printPlaces: [],
  mockupViews: [],
  garmentType: "T-Shirt",
  fabric: "6.1 oz/yd2, 100% ring spun US cotton",
  fit: "Relaxed Fit",
  features: "Garment dyed.",
  care: "",
  notes: "",
  sizes: ["S", "M", "L", "XL", "2XL", "3XL", "4XL"],
  sizeChart: {
    S: { width: 18.25, length: 26.625, sleeve: 16.25 },
    M: { width: 20.25, length: 28, sleeve: 17.75 },
    L: { width: 22, length: 29.375, sleeve: 19 },
    XL: { width: 24, length: 30.75, sleeve: 20.5 },
    "2XL": { width: 26, length: 31.625, sleeve: 21.75 },
    "3XL": { width: 27.75, length: 32.5, sleeve: 23.25 },
    "4XL": { width: 29.75, length: 33.5, sleeve: 24.625 },
  },
};
const G: CatalogStyle = { ...CC, key: "m_g5000", brand: "Gildan", style: "5000", name: "Heavy Cotton Tee", care: "Machine wash cold.", sizes: ["S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"], sizeChart: {} };
const MUG: CatalogStyle = { ...CC, key: "m_mug", category: "Bardak", brand: "Genel", style: "", name: "Ceramic Mug 11oz", kind: "Kupa", garmentType: "Kupa", fabric: "", fit: "", features: "", sizes: ["11oz"], sizeChart: {} };

const sampleColors = (n: number): CatalogColor[] => Array.from({ length: n }, (_, i) => ({ name: `Color ${i + 1}`, hex: "#112233", shade: i % 2 === 0 ? "dark" : "light" }));

registerCatalogModels([CC, G, MUG]);

describe("kayit (registry)", () => {
  test("findStyle kayittan okur; anahtar bicimi", () => {
    assert.equal(findStyle("m_cc1717")?.style, "1717");
    assert.equal(findStyle("yok"), null);
    assert.equal(findStyle(null), null);
    assert.equal(brandLabel(G), "Gildan 5000");
    assert.equal(brandLabel(MUG), "Genel Ceramic Mug 11oz");
    assert.ok(isCatalogStyleKey("clx1abc_-9"));
    assert.ok(!isCatalogStyleKey("../x"));
    assert.ok(!isCatalogStyleKey(""));
  });

  test("renk adi ve Etsy 20 karakter siniri", () => {
    assert.equal(normalizeColorName("  Washed   DENIM "), "washed denim");
    assert.equal(normalizeColorName("Hthr Navy"), normalizeColorName("Heather Navy"));
    assert.equal(etsyColorName("Heather Military Green"), "Hthr Military Green");
    assert.equal(etsyColorName("Heather Navy"), "Heather Navy");
  });
});

describe("olcu tablosu", () => {
  test("yuvarlama", () => {
    assert.equal(formatInches(26.625), "26.75");
    assert.equal(formatInches(28), "28");
    assert.equal(formatCm(20.25), "51");
  });

  test("hem inc hem cm; yalnizca sunulan bedenler", () => {
    const text = sizeChartText(CC);
    assert.match(text.split("\n")[0], /^SIZE CHART \(inches \/ cm\) - Comfort Colors 1717, Relaxed Fit$/);
    assert.equal(chartRows(text).length, 7);
    assert.ok(text.includes("M: Width 20.25 in / 51 cm | Length 28 in / 71 cm | Sleeve 17.75 in / 45 cm"));
    assert.deepEqual(chartSizes(CC, ["m", " L "]), ["M", "L"]);
    assert.deepEqual(chartSizes(CC, ["Short Sleeve / S"]), CC.sizes);
  });

  test("metinden olcu tablosu ve geri", () => {
    const chart = parseSizeChartText("S 18.25 26.625 16.25\nM: 20,28,17.75\nbozuk satir\nL 0 1 2");
    assert.deepEqual(Object.keys(chart), ["S", "M"]);
    assert.equal(chart.M.length, 28);
    assert.equal(sizeChartToText(chart, ["M", "S"]), "M 20 28 17.75\nS 18.25 26.625 16.25");
  });
});

describe("metinler ve sablon degerleri", () => {
  test("bakim: modelde yazan, yoksa Comfort Colors notu, yoksa bos", () => {
    assert.match(careText(CC), /garment-dyed/i);
    assert.equal(careText(G), "Machine wash cold.");
    assert.equal(careText(MUG), "");
    assert.ok(fabricText(CC).startsWith("Fabric: 6.1 oz"));
    assert.equal(fabricText(MUG), "");
  });

  test("model yoksa bos; nesne ya da anahtar verilebilir; olcu tablosu yoksa {size_chart} bos", () => {
    assert.deepEqual(catalogTemplateValues(null), { sizeChart: "", fabric: "", brand: "", care: "", models: "", availability: "" });
    assert.deepEqual(catalogTemplateValues("bilinmeyen"), { sizeChart: "", fabric: "", brand: "", care: "", models: "", availability: "" });
    const v = catalogTemplateValues("m_cc1717", ["S"]);
    assert.equal(v.brand, "Comfort Colors 1717");
    assert.equal(chartRows(v.sizeChart).length, 1);
    assert.equal(catalogTemplateValues(G).sizeChart, "");
    assert.equal(catalogTemplateValues(MUG).brand, "Genel Ceramic Mug 11oz");
  });
});

describe("renk uyumu", () => {
  test("eksik ve sunulmayan renkler", () => {
    const colors = sampleColors(5);
    const r = compareColors(colors, [colors[0].name.toUpperCase(), colors[1].name, "Neon Pembe"]);
    assert.equal(r.matched, 2);
    assert.equal(r.missing.length, 3);
    assert.deepEqual(r.notOffered, ["Neon Pembe"]);
  });
});

describe("sablon kodlari size_chart fabric brand care", () => {
  const data: TemplateListingData = {
    title: "T",
    price: 2500,
    variations: [
      { propertyName: "Size", value: "S", isEnabled: true },
      { propertyName: "Size", value: "M", isEnabled: true },
      { propertyName: "Color", value: "Black", isEnabled: true },
    ],
    priceMatrix: [],
  };
  const tpl = "{brand}|{fabric}|{care}\n{size_chart}";

  test("model yoksa dort kod de bos cozulur", () => {
    const r = resolveTemplate(tpl, buildTemplateContext(data, {}));
    assert.equal(r.text, "||\n");
    assert.deepEqual([...r.empty].sort(), ["{brand}", "{care}", "{fabric}", "{size_chart}"]);
  });

  test("model anahtari (kayittan) ya da model nesnesi ile doldurulur", () => {
    for (const catalogStyle of ["m_cc1717", CC]) {
      const r = resolveTemplate(tpl, buildTemplateContext(data, { catalogStyle }));
      assert.deepEqual(r.empty, []);
      assert.ok(r.text.startsWith("Comfort Colors 1717|6.1 oz/yd2"));
      assert.deepEqual(chartRows(r.text).map((l) => l.split(":")[0]), ["S", "M"]);
    }
  });

  test("kodlar yardim listesinde", () => {
    const codes: string[] = TEMPLATE_CODES.map((c) => c.code);
    for (const c of ["size_chart", "fabric", "brand", "care"]) assert.ok(codes.includes(c), c);
  });
});

describe("katalogdan profil", () => {
  test("Size = model bedenleri, Color = secilen renkler; kullanicinin tonu onde", () => {
    const colors = sampleColors(3);
    const v = buildCatalogVariations(CC, colors);
    assert.deepEqual(v.variations[0].values.map((x) => x.value), CC.sizes);
    assert.equal(v.variations[1].isColor, true);
    assert.deepEqual(v.variations[1].values.map((x) => [x.value, x.shade]), colors.map((c) => [c.name, c.shade]));
    const c = colors[1];
    assert.equal(buildCatalogVariations(CC, [c], new Map([[c.name, "dark" as const]])).variations[1].values[0].shade, "dark");
  });

  test("tam profil girdisi gecerli, pasif, model bagli", () => {
    const res = buildCatalogProfileInput(CC, { colors: sampleColors(5) });
    assert.ok(res.ok);
    if (!res.ok) return;
    assert.ok(profileInputSchema.safeParse(res.input).success);
    assert.equal(res.input.isActive, false);
    assert.equal(res.input.catalogStyle, "m_cc1717");
    assert.equal(res.input.price, CATALOG_DEFAULT_PRICE);
    for (const code of ["{size_chart}", "{fabric}", "{brand}", "{care}"]) assert.ok(catalogDescriptionTemplate().includes(code));
    assert.ok(catalogProfileName(CC).startsWith("Comfort Colors 1717"));
  });

  test("renk secilmediyse ve cok fazla renk secildiyse hata (400 urun siniri)", () => {
    assert.ok(!buildCatalogProfileInput(CC, { colors: [] }).ok);
    assert.equal(maxColorsFor(G), 50);
    const many = buildCatalogProfileInput(G, { colors: sampleColors(60) });
    assert.ok(!many.ok && many.error === "tooMany" && many.max === 50);
    assert.ok(buildCatalogProfileInput(G, { colors: sampleColors(50) }).ok);
  });
});

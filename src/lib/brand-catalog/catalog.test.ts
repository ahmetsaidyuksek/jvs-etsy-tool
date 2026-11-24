// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/brand-catalog/catalog.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { profileInputSchema } from "@/lib/profiles/types";
import { buildTemplateContext, resolveTemplate, TEMPLATE_CODES, type TemplateListingData } from "@/lib/templates/listing-template";
import {
  CATALOG_STYLES,
  brandLabel,
  careText,
  catalogTemplateValues,
  chartSizes,
  colorHexByName,
  compareColors,
  etsyColorName,
  fabricText,
  findColorByName,
  findStyle,
  formatCm,
  formatInches,
  normalizeColorName,
  sizeChartText,
} from "./catalog";
import { CATALOG_DEFAULT_PRICE, buildCatalogProfileInput, buildCatalogVariations, catalogDescriptionTemplate, catalogProfileName, maxColorsFor } from "./profile-builder";

const chartRows = (text: string) => text.split("\n").filter((l) => /^[A-Z0-9]+: Width/.test(l));

describe("veri", () => {
  test("7 model, Comfort Colors ve Gildan", () => {
    assert.equal(CATALOG_STYLES.length, 7);
    assert.deepEqual([...new Set(CATALOG_STYLES.map((s) => s.brand))], ["Comfort Colors", "Gildan"]);
    for (const s of CATALOG_STYLES) {
      assert.ok(s.colors.length > 0 && s.sizes.length > 0);
      for (const size of s.sizes) assert.ok(s.sizeChart[size], `${s.key} ${size}`);
      for (const c of s.colors) assert.match(c.hex, /^#[0-9A-Fa-f]{6}$/);
    }
  });
});

describe("model ve renk arama", () => {
  test("findStyle", () => {
    assert.equal(findStyle("cc-1717")?.style, "1717");
    assert.equal(brandLabel(findStyle("gildan-5000")!), "Gildan 5000");
    assert.equal(findStyle("yok"), null);
    assert.equal(findStyle(null), null);
    assert.equal(findStyle(""), null);
  });

  test("renk adi buyuk/kucuk harf ve bosluk duyarsiz, modeller arasi", () => {
    assert.equal(normalizeColorName("  Washed   DENIM "), "washed denim");
    const a = findColorByName("washed denim");
    assert.ok(a);
    assert.equal(colorHexByName("  WASHED   Denim "), a.hex);
    assert.equal(colorHexByName("Black")?.startsWith("#"), true);
    assert.equal(colorHexByName("Bu renk yok"), null);
    assert.equal(colorHexByName(""), null);
  });

  test("styleKey verilirse once o modelin rengi", () => {
    const own = findStyle("gildan-5000")!.colors[0];
    assert.equal(findColorByName(own.name, "gildan-5000")?.hex, own.hex);
  });

  test("Etsy 20 karakter siniri: Heather kisaltilir ve kisa ad da ayni rengi bulur", () => {
    assert.equal(etsyColorName("Heather Military Green"), "Hthr Military Green");
    assert.equal(etsyColorName("Heather Navy"), "Heather Navy");
    assert.equal(etsyColorName("  Black "), "Black");
    for (const s of CATALOG_STYLES) for (const c of s.colors) assert.ok([...etsyColorName(c.name)].length <= 20, c.name);
    assert.equal(colorHexByName("Hthr Military Green"), colorHexByName("Heather Military Green"));
    assert.ok(colorHexByName("Hthr Military Green"));
  });
});

describe("olcu tablosu metni", () => {
  const cc = findStyle("cc-1717")!;

  test("yuvarlama", () => {
    assert.equal(formatInches(18.25), "18.25");
    assert.equal(formatInches(26.625), "26.75");
    assert.equal(formatInches(28), "28");
    assert.equal(formatCm(20.25), "51");
    assert.equal(formatCm(28), "71");
  });

  test("hem inc hem cm; duz metin (HTML/markdown yok)", () => {
    const text = sizeChartText(cc);
    assert.match(text.split("\n")[0], /^SIZE CHART \(inches \/ cm\) - Comfort Colors 1717, Relaxed Fit$/);
    assert.equal(chartRows(text).length, 7);
    assert.ok(text.includes("M: Width 20.25 in / 51 cm | Length 28 in / 71 cm | Sleeve 17.75 in / 45 cm"));
    assert.ok(!/[<>#*]/.test(text));
  });

  test("yalniz inc / yalniz cm", () => {
    const inch = sizeChartText(cc, { unit: "in" });
    assert.ok(inch.startsWith("SIZE CHART (inches)"));
    assert.ok(inch.includes("M: Width 20.25 in | Length 28 in | Sleeve 17.75 in"));
    assert.ok(!inch.includes(" cm"));
    const cm = sizeChartText(cc, { unit: "cm" });
    assert.ok(cm.startsWith("SIZE CHART (cm)"));
    assert.ok(cm.includes("M: Width 51 cm | Length 71 cm | Sleeve 45 cm"));
    assert.ok(!cm.includes(" in "));
  });

  test("yalnizca sunulan bedenler; eslesme yoksa tum tablo", () => {
    assert.deepEqual(chartSizes(cc, ["m", " L "]), ["M", "L"]);
    assert.equal(chartRows(sizeChartText(cc, { sizes: ["S", "M"] })).length, 2);
    assert.deepEqual(chartSizes(cc, ["Short Sleeve / S"]), cc.sizes);
    assert.deepEqual(chartSizes(cc, []), cc.sizes);
  });
});

describe("metinler", () => {
  test("kumas ve bakim", () => {
    const cc = findStyle("cc-1717")!;
    const g = findStyle("gildan-5000")!;
    assert.ok(fabricText(cc).startsWith("Fabric: 6.1 oz"));
    assert.match(careText(cc), /garment-dyed/i);
    assert.match(careText(cc), /color variation/i);
    assert.equal(careText(g), "Machine wash cold inside out, tumble dry low.");
  });

  test("katalog sablon degerleri: model yoksa bos", () => {
    assert.deepEqual(catalogTemplateValues(null), { sizeChart: "", fabric: "", brand: "", care: "" });
    assert.deepEqual(catalogTemplateValues("bilinmeyen"), { sizeChart: "", fabric: "", brand: "", care: "" });
    const v = catalogTemplateValues("cc-1717", ["S"]);
    assert.equal(v.brand, "Comfort Colors 1717");
    assert.ok(v.fabric.startsWith("6.1 oz"));
    assert.equal(chartRows(v.sizeChart).length, 1);
  });
});

describe("renk uyumu", () => {
  test("eksik ve sunulmayan renkler", () => {
    const style = findStyle("cc-1717")!;
    const some = [style.colors[0].name.toUpperCase(), style.colors[1].name, "Neon Pembe"];
    const r = compareColors(style, some);
    assert.equal(r.matched, 2);
    assert.equal(r.missing.length, style.colors.length - 2);
    assert.deepEqual(r.notOffered, ["Neon Pembe"]);
    assert.equal(compareColors(style, []).missing.length, style.colors.length);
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
    assert.deepEqual(r.unknown, []);
    assert.deepEqual([...r.empty].sort(), ["{brand}", "{care}", "{fabric}", "{size_chart}"]);
  });

  test("model varsa doldurulur ve olcu tablosu ilanin bedenleriyle sinirlanir", () => {
    const r = resolveTemplate(tpl, buildTemplateContext(data, { catalogStyle: "cc-1717" }));
    assert.deepEqual(r.unknown, []);
    assert.deepEqual(r.empty, []);
    assert.ok(r.text.startsWith("Comfort Colors 1717|6.1 oz/yd2"));
    assert.ok(r.text.includes("Garment-dyed"));
    assert.deepEqual(chartRows(r.text).map((l) => l.split(":")[0]), ["S", "M"]);
  });

  test("kodlar yardim listesinde", () => {
    const codes: string[] = TEMPLATE_CODES.map((c) => c.code);
    for (const c of ["size_chart", "fabric", "brand", "care"]) assert.ok(codes.includes(c), c);
  });
});

describe("katalogdan profil", () => {
  const style = findStyle("cc-1717")!;

  test("Size = model bedenleri, Color = secilen renkler (renk olarak isaretli, tonlariyla)", () => {
    const colors = style.colors.slice(0, 3);
    const v = buildCatalogVariations(style, colors);
    assert.equal(v.variations.length, 2);
    assert.equal(v.variations[0].name, "Size");
    assert.deepEqual(v.variations[0].values.map((x) => x.value), style.sizes);
    assert.equal(v.variations[1].name, "Color");
    assert.equal(v.variations[1].isColor, true);
    assert.deepEqual(v.variations[1].values.map((x) => [x.value, x.shade]), colors.map((c) => [c.name, c.shade]));
  });

  test("kullanicinin tonu katalog tonunun onune gecer", () => {
    const c = style.colors.find((x) => x.shade === "light")!;
    const v = buildCatalogVariations(style, [c], new Map([[c.name, "dark" as const]]));
    assert.equal(v.variations[1].values[0].shade, "dark");
  });

  test("tam profil girdisi gecerli, pasif, sablonda yeni kodlar, model bagli", () => {
    const res = buildCatalogProfileInput(style, { colors: style.colors.slice(0, 5) });
    assert.ok(res.ok);
    if (!res.ok) return;
    const parsed = profileInputSchema.safeParse(res.input);
    assert.ok(parsed.success, JSON.stringify(parsed.success ? "" : parsed.error.issues));
    assert.equal(res.input.isActive, false);
    assert.equal(res.input.catalogStyle, "cc-1717");
    assert.equal(res.input.name, "Comfort Colors 1717 Tee");
    assert.equal(res.input.price, CATALOG_DEFAULT_PRICE);
    for (const code of ["{size_chart}", "{fabric}", "{brand}", "{care}"]) assert.ok(catalogDescriptionTemplate().includes(code));
    assert.equal(catalogProfileName(findStyle("cc-1566")!), "Comfort Colors 1566 Sweatshirt");
  });

  test("renk secilmediyse ve cok fazla renk secildiyse hata (400 urun siniri)", () => {
    const none = buildCatalogProfileInput(style, { colors: [] });
    assert.ok(!none.ok && none.error === "noColors");
    const g = findStyle("gildan-5000")!; // 8 beden -> en fazla 50 renk
    assert.equal(maxColorsFor(g), 50);
    const many = buildCatalogProfileInput(g, { colors: g.colors });
    assert.ok(!many.ok && many.error === "tooMany" && many.max === 50 && many.count === g.colors.length);
    const ok = buildCatalogProfileInput(g, { colors: g.colors.slice(0, 50) });
    assert.ok(ok.ok);
    if (ok.ok) assert.ok(profileInputSchema.safeParse(ok.input).success);
  });
});

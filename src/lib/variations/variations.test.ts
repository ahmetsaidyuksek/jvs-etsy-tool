// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/variations/variations.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPriceMatrix, effectiveCell } from "@/lib/profiles/matrix";
import { compatibleColors } from "@/lib/profiles/colors";
import { buildProfilePricing } from "@/lib/profiles/build-listing";
import { COLORS, SIZES, productionLegacy } from "@/test-support/production-profile";
import { priceModeToVaryOn, varyOnToPriceMode } from "./alias";
import {
  enabledCount,
  inferPriceMode,
  listCells,
  listCombinations,
  productCount,
  resolveCell,
  setCombosEnabled,
  validatePriceMode,
} from "./combos";
import { dropVariation, filterByInkTone } from "./ink";
import { legacyToModel, modelToLegacy, modelToLegacyColumns, rowToModel, type LegacyVariations } from "./legacy";
import { checkProductLimit, modelProductCap, productCap, validateModel } from "./limits";
import { groupOf, listGroups, parseVariationModel, serializeVariationModel, valuesByGroup } from "./model";
import { variationsInputSchema } from "./schema";
import type { Variation, VariationModel } from "./types";
import { compareLegacyAndModel } from "./verify";

const v = (name: string, values: string[], isColor = false): Variation => ({
  name,
  isColor,
  values: values.map((value) => (isColor ? { value, shade: "light" as const } : { value })),
  groupPrices: [],
});
const base = { priceCents: 2000, costCents: 1000 };

test("kombinasyonlar: kartezyen carpim, varyasyon sirasi; varyasyonsuz = tek bos kombinasyon", () => {
  const vars = [v("Size", ["S", "M"]), v("Color", ["Red", "Blue", "Green"], true), v("Style", ["A", "B"])];
  const c = listCombinations(vars);
  assert.equal(c.length, 12);
  assert.deepEqual(c[0], ["S", "Red", "A"]);
  assert.deepEqual(c[1], ["S", "Red", "B"]);
  assert.deepEqual(c[11], ["M", "Green", "B"]);
  assert.equal(productCount(vars), 12);
  assert.deepEqual(listCombinations([]), [[]]);
  assert.equal(productCount([]), 1);
});

test("gruplar: ' / ' oncesi; Etsy'ye metnin tamami gider", () => {
  assert.equal(groupOf("Short Sleeve / S"), "Short Sleeve");
  assert.equal(groupOf("S"), null);
  assert.equal(groupOf(" / S"), null);
  const vals = [{ value: "A / 1" }, { value: "A / 2" }, { value: "B / 1" }, { value: "X" }];
  assert.deepEqual(listGroups(vals), ["A", "B"]);
  assert.deepEqual([...valuesByGroup(vals).keys()], ["A", "B", ""]);
});

function threeVar(mode: VariationModel["priceMode"]): VariationModel {
  return {
    variations: [
      { name: "Size", isColor: false, groupPrices: [{ group: "Tall", priceCents: 2600, costCents: 1300 }], values: [{ value: "Tall / S" }, { value: "Tall / M", priceCents: 2700 }, { value: "Reg" }] },
      { name: "Color", isColor: true, groupPrices: [], values: [{ value: "Black", shade: "dark", priceCents: 2300 }, { value: "White", shade: "light" }] },
      { name: "Style", isColor: false, groupPrices: [], values: [{ value: "Plain", priceCents: 2900 }, { value: "Fancy" }] },
    ],
    priceMode: mode,
    combos: [
      { keys: ["Reg", "White", "Fancy"], priceCents: 3100, costCents: null },
      { keys: ["Reg", "Black", "Plain"], priceCents: null, costCents: null, enabled: false },
    ],
  };
}

test("fiyat cozumu: none / variation:i / all / null — oncelik zinciri", () => {
  const price = (mode: VariationModel["priceMode"], keys: string[]) => resolveCell(threeVar(mode), base, keys).priceCents;
  // none: her zaman baz
  assert.equal(price("none", ["Tall / M", "Black", "Plain"]), 2000);
  // variation:0: deger > grup > baz; kombinasyon ayari ve diger varyasyonlar yok sayilir
  assert.equal(price("variation:0", ["Tall / M", "Black", "Plain"]), 2700);
  assert.equal(price("variation:0", ["Tall / S", "White", "Fancy"]), 2600);
  assert.equal(price("variation:0", ["Reg", "White", "Fancy"]), 2000);
  // variation:1 / variation:2
  assert.equal(price("variation:1", ["Reg", "Black", "Fancy"]), 2300);
  assert.equal(price("variation:1", ["Reg", "White", "Fancy"]), 2000);
  assert.equal(price("variation:2", ["Tall / S", "Black", "Plain"]), 2900);
  // all: kombinasyon > v0 deger > v0 grup > v1 deger > v2 deger > baz
  assert.equal(price("all", ["Reg", "White", "Fancy"]), 3100);
  assert.equal(price("all", ["Tall / M", "Black", "Plain"]), 2700);
  assert.equal(price("all", ["Tall / S", "Black", "Plain"]), 2600);
  assert.equal(price("all", ["Reg", "Black", "Fancy"]), 2300);
  assert.equal(price("all", ["Reg", "White", "Plain"]), 2900);
  assert.equal(price("all", ["Reg", "White", "Fancy"]), 3100);
  // null (eski): kombinasyon > renk olmayan ilk varyasyonun deger fiyati > baz; grup/renk yok sayilir
  assert.equal(price(null, ["Tall / M", "Black", "Plain"]), 2700);
  assert.equal(price(null, ["Tall / S", "Black", "Plain"]), 2000);
  assert.equal(price(null, ["Reg", "White", "Fancy"]), 3100);
});

test("maliyet ayni zinciri bagimsiz izler; fiyat-ozel isaretleri yalniz null/all kiplerinde", () => {
  const m = threeVar("all");
  assert.equal(resolveCell(m, base, ["Tall / S", "Black", "Plain"]).costCents, 1300); // grup maliyeti
  assert.equal(resolveCell(m, base, ["Reg", "Black", "Plain"]).costCents, 1000); // baz
  assert.equal(resolveCell(m, base, ["Reg", "White", "Fancy"]).priceOverridden, true);
  assert.equal(resolveCell(threeVar("variation:0"), base, ["Reg", "White", "Fancy"]).priceOverridden, false);
});

test("etkin/devre disi cozumu ve sayim", () => {
  const m = threeVar("all");
  assert.equal(resolveCell(m, base, ["Reg", "Black", "Plain"]).enabled, false);
  assert.equal(resolveCell(m, base, ["Reg", "Black", "Fancy"]).enabled, true);
  assert.equal(productCount(m.variations), 12);
  assert.equal(enabledCount(m), 11);
  const off = setCombosEnabled(m.combos, [["Tall / S", "White", "Plain"], ["Reg", "White", "Fancy"]], false);
  assert.equal(off.length, 3);
  const back = setCombosEnabled(off, [["Reg", "Black", "Plain"], ["Tall / S", "White", "Plain"]], true);
  assert.deepEqual(back.map((c) => c.keys.join("|")), ["Reg|White|Fancy"]); // fiyat ayari olan kalir, bos olanlar silinir
});

test("urun sayisi sinirlari: 3 varyasyon 2500; fiyat tum varyasyonlara bagliysa 400; <3 varyasyonda 400", () => {
  assert.equal(productCap(3, false), 2500);
  assert.equal(productCap(3, true), 400);
  assert.equal(productCap(2, false), 400);
  assert.equal(productCap(1, false), 400);
  assert.equal(modelProductCap({ variations: [v("A", ["1"]), v("B", ["1"]), v("C", ["1"])], priceMode: "variation:0" }), 2500);
  assert.equal(modelProductCap({ variations: [v("A", ["1"]), v("B", ["1"]), v("C", ["1"])], priceMode: "all" }), 400);
  assert.equal(modelProductCap({ variations: [v("A", ["1"]), v("B", ["1"]), v("C", ["1"])], priceMode: null }), 400);
  assert.equal(checkProductLimit(401, 400)?.includes("400"), true);
  assert.equal(checkProductLimit(2500, 2500), null);
  const vals = (n: number) => Array.from({ length: n }, (_, i) => `v${i}`);
  const big = (mode: VariationModel["priceMode"], n: number): VariationModel => ({
    variations: [v("A", vals(n)), v("B", vals(n)), v("C", vals(n))],
    priceMode: mode,
    combos: [],
  });
  assert.equal(validateModel(big("variation:1", 13)), null); // 2197
  assert.match(validateModel(big("variation:1", 14)) ?? "", /2500/); // 2744
  assert.match(validateModel(big("all", 8)) ?? "", /400/); // 512 > 400
  assert.equal(validateModel(big("all", 7)), null); // 343
});

test("model dogrulamasi: 1-3 varyasyon, tek renk varyasyonu, benzersizlik, kip, en az bir etkin", () => {
  assert.equal(validateModel({ variations: [], priceMode: null, combos: [] }), null);
  assert.match(validateModel({ variations: [v("A", ["1"]), v("B", ["1"]), v("C", ["1"]), v("D", ["1"])], priceMode: null, combos: [] }) ?? "", /En fazla 3/);
  assert.match(validateModel({ variations: [v("A", ["1"], true), v("B", ["1"], true)], priceMode: null, combos: [] }) ?? "", /renk varyasyonu/);
  assert.match(validateModel({ variations: [v("A", ["1"]), v("a", ["1"])], priceMode: null, combos: [] }) ?? "", /benzersiz/);
  assert.match(validateModel({ variations: [v("A", ["x", "X"])], priceMode: null, combos: [] }) ?? "", /benzersiz/);
  assert.match(validateModel({ variations: [v("A", [])], priceMode: null, combos: [] }) ?? "", /en az 1 değer/);
  assert.match(validateModel({ variations: [v("A", ["1"])], priceMode: "variation:1", combos: [] }) ?? "", /var olmayan/);
  assert.match(
    validateModel({ variations: [v("A", ["1"])], priceMode: null, combos: [{ keys: ["1"], priceCents: null, costCents: null, enabled: false }] }) ?? "",
    /etkin/,
  );
  assert.equal(validatePriceMode("all", 0)?.length ? true : false, true);
  assert.equal(validatePriceMode("none", 0), null);
});

test("kip alias: eski adlar <-> genel kip", () => {
  assert.equal(priceModeToVaryOn("variation:0"), "size");
  assert.equal(priceModeToVaryOn("variation:1"), "color");
  assert.equal(priceModeToVaryOn("variation:2"), "variation:2");
  assert.equal(priceModeToVaryOn("all"), "both");
  assert.equal(priceModeToVaryOn(null), null);
  assert.equal(varyOnToPriceMode("both", 2), "all");
  assert.equal(varyOnToPriceMode("size", 2), "variation:0");
  assert.equal(varyOnToPriceMode("color", 2), "variation:1");
  assert.equal(varyOnToPriceMode("color", 1), "variation:0");
  assert.equal(varyOnToPriceMode("size", 0), "none");
  assert.equal(varyOnToPriceMode(null), null);
});

test("kip cikarimi: esit -> none; tek varyasyona bagli -> variation:i; aksi all", () => {
  const rows = (f: (k: string[]) => number) => listCombinations([v("A", ["a1", "a2"]), v("B", ["b1", "b2"]), v("C", ["c1", "c2"])]).map((keys) => ({ keys, price: f(keys) }));
  assert.equal(inferPriceMode(rows(() => 5)), "none");
  assert.equal(inferPriceMode(rows((k) => (k[0] === "a1" ? 5 : 6))), "variation:0");
  assert.equal(inferPriceMode(rows((k) => (k[1] === "b1" ? 5 : 6))), "variation:1");
  assert.equal(inferPriceMode(rows((k) => (k[2] === "c1" ? 5 : 6))), "variation:2");
  assert.equal(inferPriceMode(rows((k) => (k[0] === "a1" ? 5 : 6) + (k[2] === "c1" ? 0 : 10))), "all");
  assert.equal(inferPriceMode([]), "none");
});

test("murekkep tonu: renk varyasyonu uzerinden suzme; uyan renk yoksa varyasyon cikarilir", () => {
  const m: VariationModel = {
    variations: [
      v("Size", ["S", "M"]),
      { name: "Color", isColor: true, groupPrices: [], values: [{ value: "Black", shade: "dark" }, { value: "White", shade: "light" }, { value: "Navy", shade: "dark" }] },
    ],
    priceMode: "variation:1",
    combos: [{ keys: ["S", "White"], priceCents: null, costCents: null, enabled: false }],
  };
  assert.deepEqual(filterByInkTone(m, "any").model, m);
  const light = filterByInkTone(m, "light"); // acik murekkep -> koyu kiyafet
  assert.deepEqual(light.model.variations[1].values.map((x) => x.value), ["Black", "Navy"]);
  assert.equal(light.colorCount, 2);
  assert.equal(light.model.combos.length, 0); // White'a ait ayar atilir
  const dark = filterByInkTone(m, "dark");
  assert.deepEqual(dark.model.variations[1].values.map((x) => x.value), ["White"]);
  const none = filterByInkTone({ ...m, variations: [m.variations[0], { ...m.variations[1], values: [{ value: "Black", shade: "dark" }] }] }, "dark");
  assert.equal(none.noCompatibleColor, true);
  assert.equal(none.model.variations.length, 1);
  assert.equal(none.model.priceMode, "none"); // renk varyasyonu cikti: kip onu gosteriyordu
  assert.equal(filterByInkTone({ variations: [v("Size", ["S"])], priceMode: null, combos: [] }, "light").colorCount, 0);
  // renk 1. sirada ise cikarinca kip dizini kayar
  const first: VariationModel = { variations: [m.variations[1], m.variations[0]], priceMode: "variation:1", combos: [] };
  assert.equal(dropVariation(first, 0).priceMode, "variation:0");
});

test("model JSON gidis-donus ve bozuk girdi", () => {
  const m = threeVar("variation:2");
  assert.deepEqual(parseVariationModel(serializeVariationModel(m)), m);
  assert.equal(parseVariationModel("{bozuk"), null);
  assert.equal(parseVariationModel(null), null);
  assert.equal(parseVariationModel('{"variations":[{"name":"A","isColor":true,"values":[{"value":"x"}]},{"name":"B","isColor":true,"values":[{"value":"y"}]}]}')!.variations[1].isColor, false);
});

test("zod girdisi: dolar -> sent; 3 varyasyon; hatalar", () => {
  const ok = variationsInputSchema.safeParse({
    variations: [
      { name: "Size", values: [{ value: "S", price: 20 }, { value: "M" }] },
      { name: "Color", isColor: true, values: [{ value: "Black", shade: "dark" }] },
      { name: "Style", values: [{ value: "A" }] },
    ],
    priceMode: "variation:0",
  });
  assert.ok(ok.success);
  const bad = variationsInputSchema.safeParse({ variations: [{ name: "A", values: [{ value: "x" }] }], priceMode: "variation:5" });
  assert.equal(bad.success, false);
  assert.equal(variationsInputSchema.safeParse({ variations: [1, 2, 3, 4].map((i) => ({ name: `V${i}`, values: [{ value: "x" }] })) }).success, false);
});

// --- Uretim profili regresyonu ----------------------------------------------------------------------------------------

test("uretim profili: 174 devre disi kombinasyon sayisi", () => {
  const l = productionLegacy("both");
  assert.equal(l.cellOverrides.filter((c) => c.enabled === false).length, 174);
  assert.equal(SIZES.length * COLORS.length, 400);
});

test("REGRESYON: uretim bicimli profil — eski ve genel cozum tum 400 hucrede AYNI fiyat/maliyet/etkin", () => {
  for (const mode of ["both", "size", "color", "none", null]) {
    const legacy = productionLegacy(mode);
    for (const baseCost of [null, 900]) {
      assert.deepEqual(compareLegacyAndModel({ legacy, priceCents: 2499, baseCostCents: baseCost }), [], `kip=${mode}`);
    }
  }
  // dogrudan: effectiveCell ile resolveCell hucre hucre
  const legacy = productionLegacy("both");
  const model = legacyToModel(legacy);
  assert.equal(model.priceMode, "all");
  assert.equal(model.variations.length, 2);
  assert.equal(model.variations[1].isColor, true);
  assert.equal(enabledCount(model), 400 - 174);
  for (const s of legacy.sizes)
    for (const c of legacy.colors) {
      const a = effectiveCell({ price: 2499, baseCostCents: 900, sizes: legacy.sizes, cellOverrides: legacy.cellOverrides, colors: legacy.colors, priceVaryOn: "both", sizeGroupPrices: legacy.sizeGroupPrices }, s.value, c.value);
      const b = resolveCell(model, { priceCents: 2499, costCents: 900 }, [s.value, c.value]);
      assert.equal(a.priceCents, b.priceCents);
      assert.equal(a.costCents, b.costCents);
      assert.equal(a.enabled, b.enabled);
    }
  // gidis-donus eski sutunlari birebir verir (aynalama)
  const cols = modelToLegacyColumns(model, { sizeName: "Size", colorName: "Color" });
  assert.deepEqual(JSON.parse(cols.cellOverrides), JSON.parse(JSON.stringify(legacy.cellOverrides)));
  assert.deepEqual(JSON.parse(cols.sizeOptions), legacy.sizes);
  assert.deepEqual(JSON.parse(cols.colorOptions), JSON.parse(JSON.stringify(legacy.colors)));
  assert.deepEqual(JSON.parse(cols.sizeGroupPrices), legacy.sizeGroupPrices);
  assert.equal(cols.priceVaryOn, "both");
});

test("REGRESYON: ilan olusturma matrisi (her murekkep tonu) eski buildPriceMatrix ile ayni", () => {
  for (const mode of ["both", "size", "color", "none", null] as const) {
    const legacy = productionLegacy(mode);
    const profile = { price: 2499, baseCostCents: 900, ...legacy, priceVaryOn: mode } as Parameters<typeof buildProfilePricing>[0];
    for (const tone of ["any", "light", "dark"]) {
      const colors = compatibleColors(legacy.colors, tone);
      const old = buildPriceMatrix({ ...profile, colors: legacy.colors } as unknown as Parameters<typeof buildPriceMatrix>[0], colors);
      const now = buildProfilePricing(profile, tone);
      assert.deepEqual(now.priceMatrix, old, `kip=${mode} ton=${tone}`);
      assert.equal(now.colorCount, colors.length);
      assert.equal(now.priceVaryOn, mode);
    }
  }
});

test("eski gorunum: modelden gidis-donus; 3 varyasyon eski gorunume sigmaz ama model korunur", () => {
  const legacy = productionLegacy("size");
  assert.deepEqual(modelToLegacy(legacyToModel(legacy)).sizes, legacy.sizes);
  const m = threeVar("variation:2");
  const view = modelToLegacy(m);
  assert.equal(view.sizes.length, 3);
  assert.equal(view.colors.length, 2);
  assert.equal(view.priceVaryOn, "variation:2");
  assert.equal(view.cellOverrides.length, 0); // 3 varyasyonlu kombinasyonlar eski gorunumde yok
  assert.deepEqual(rowToModel({ ...modelToLegacyColumns(m), variationsJson: serializeVariationModel(m) }), m);
});

test("eski satir (variationsJson bos) eski sutunlardan ayni modeli turetir; tek eksenli/bos profiller", () => {
  const legacy = productionLegacy("both");
  const cols = {
    sizeName: "Size",
    sizeOptions: JSON.stringify(legacy.sizes),
    colorName: "Color",
    colorOptions: JSON.stringify(legacy.colors),
    cellOverrides: JSON.stringify(legacy.cellOverrides),
    priceVaryOn: "both",
    sizeGroupPrices: JSON.stringify(legacy.sizeGroupPrices),
  };
  assert.deepEqual(rowToModel(cols), legacyToModel(legacy));
  const sizesOnly: LegacyVariations = { ...legacy, colors: [], cellOverrides: [], priceVaryOn: "size" };
  assert.deepEqual(compareLegacyAndModel({ legacy: sizesOnly, priceCents: 2000, baseCostCents: null }), []);
  const colorsOnly: LegacyVariations = { ...legacy, sizes: [], cellOverrides: [], priceVaryOn: "color" };
  assert.deepEqual(compareLegacyAndModel({ legacy: colorsOnly, priceCents: 2000, baseCostCents: null }), []);
  const empty: LegacyVariations = { ...legacy, sizes: [], colors: [], cellOverrides: [], priceVaryOn: "both" };
  assert.deepEqual(compareLegacyAndModel({ legacy: empty, priceCents: 2000, baseCostCents: null }), []);
  assert.equal(listCells(legacyToModel(empty), { priceCents: 2000, costCents: null }).length, 1);
});

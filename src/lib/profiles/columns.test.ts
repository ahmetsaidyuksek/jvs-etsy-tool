// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/profiles/columns.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseProfileRow,
  preserveAbsentColumns,
  rowFromProfile,
  emptyProfileRow,
  isGenericRow,
  legacyImportConflict,
  profileRowSummary,
  LEGACY_OPTIONAL_KEYS,
  PROFILE_EXPORT_COLUMNS,
  type ProfileRow,
} from "./columns";
import { legacyToModel } from "@/lib/variations/legacy";
import { profileInputSchema, type ProfileDTO } from "./types";

const base0: Omit<ProfileDTO, "variationModel"> = {
  id: "p1",
  name: "Tee",
  isActive: true,
  description: "Soft tee",
  price: 2499,
  quantity: 999,
  sizeName: "Size",
  sizes: ["Short Sleeve / S", "Short Sleeve / M", "Long Sleeve / S", "Youth / XS"].map((value) => ({ value, priceCents: null, costCents: null })),
  colorName: "Color",
  colors: [
    { value: "Black", shade: "dark", priceCents: 2699, costCents: 1250 },
    { value: "White", shade: "light" },
    { value: "Navy", shade: "dark" },
  ],
  taxonomyId: null,
  shippingProfileId: null,
  returnPolicyId: null,
  readinessStateId: null,
  productionPartnerIds: [],
  materials: [],
  whoMade: "i_did",
  whenMade: "made_to_order",
  isDigital: false,
  isSupply: false,
  tags: [],
  styles: [],
  itemWeight: null,
  itemLength: null,
  itemWidth: null,
  itemHeight: null,
  itemWeightUnit: null,
  itemDimensionsUnit: null,
  shouldAutoRenew: true,
  isTaxable: true,
  attributes: [],
  personalization: { enabled: false, required: false, instructions: "", charLimit: 256, questions: [] },
  cellOverrides: [
    { size: "Short Sleeve / M", color: "Black", priceCents: 2699, costCents: 1200 },
    { size: "Youth / XS", color: "Black", priceCents: null, costCents: null, enabled: false },
    { size: "Youth / XS", color: "Navy", priceCents: null, costCents: null, enabled: false },
  ],
  priceVaryOn: "both",
  baseCostCents: null,
  buyerShippingCents: null,
  notes: null,
  catalogStyle: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const base: ProfileDTO = { ...base0, variationModel: legacyToModel(base0) };

// ESKİ dosyalardaki grup fiyatları (grup özelliği kaldırıldı; içe aktarmada bedenlerin fiyatına indirilir)
const LEGACY_GROUPS = [
  { group: "Short Sleeve", priceCents: 2499, costCents: 1150 },
  { group: "Long Sleeve", priceCents: 2999, costCents: null },
];

// ESKI biçim satırı (beden x renk sütunları): eski dosyaların içe aktarımının değişmediğini sınar.
const money = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2));
function legacyRowFromProfile(p: ProfileDTO): ProfileRow {
  const row = { ...emptyProfileRow(), ...rowFromProfile({ ...p, variationModel: { variations: [], priceMode: "none", combos: [] } }) };
  row.size_name = p.sizeName;
  row.sizes = p.sizes.map((s) => s.value).join(", ");
  row.color_name = p.colorName;
  row.light_colors = p.colors.filter((c) => c.shade === "light").map((c) => c.value).join(", ");
  row.dark_colors = p.colors.filter((c) => c.shade === "dark").map((c) => c.value).join(", ");
  row.price_vary_on = p.priceVaryOn ?? "auto";
  row.group_prices = LEGACY_GROUPS.filter((g) => g.priceCents != null).map((g) => `${g.group}=${money(g.priceCents)}`).join("; ");
  row.group_costs = LEGACY_GROUPS.filter((g) => g.costCents != null).map((g) => `${g.group}=${money(g.costCents)}`).join("; ");
  row.color_prices = p.colors.filter((c) => c.priceCents != null).map((c) => `${c.value}=${money(c.priceCents)}`).join("; ");
  row.color_costs = p.colors.filter((c) => c.costCents != null).map((c) => `${c.value}=${money(c.costCents)}`).join("; ");
  row.cell_prices = p.cellOverrides.filter((c) => c.priceCents != null).map((c) => `${c.size}|${c.color}=${money(c.priceCents)}`).join("; ");
  row.cell_costs = p.cellOverrides.filter((c) => c.costCents != null).map((c) => `${c.size}|${c.color}=${money(c.costCents)}`).join("; ");
  row.disabled_combos = p.cellOverrides.filter((c) => c.enabled === false).map((c) => `${c.size}|${c.color}`).join("; ");
  return row;
}

test("fiyatlandirma sutunlari tam gidis-donus (eski biçim)", () => {
  const row = legacyRowFromProfile(base);
  assert.equal(row.price_vary_on, "both");
  assert.equal(row.group_prices, "Short Sleeve=24.99; Long Sleeve=29.99");
  assert.equal(row.color_prices, "Black=26.99");
  assert.equal(row.cell_prices, "Short Sleeve / M|Black=26.99");
  assert.equal(row.disabled_combos, "Youth / XS|Black; Youth / XS|Navy");

  const res = parseProfileRow(row);
  assert.ok(res.ok, JSON.stringify(res));
  if (!res.ok) return;
  const input = profileInputSchema.parse(res.input);
  assert.equal(input.priceVaryOn, "both");
  // grup fiyatları bedenlerin kendi fiyatına indirilir (kip both): etkin fiyatlar eski dosyadakiyle aynı
  assert.deepEqual(
    input.sizes.map((x) => [x.value, x.price ?? null, x.cost ?? null]),
    [
      ["Short Sleeve / S", 24.99, 11.5],
      ["Short Sleeve / M", 24.99, 11.5],
      ["Long Sleeve / S", 29.99, null],
      ["Youth / XS", null, null],
    ],
  );
  assert.ok(!("sizeGroups" in input));
  assert.equal(input.colors.find((c) => c.value === "Black")?.price, 26.99);
  assert.equal(input.colors.find((c) => c.value === "Black")?.cost, 12.5);
  assert.deepEqual(
    input.cells.map((c) => [c.size, c.color, c.price ?? null, c.cost ?? null, c.enabled ?? true]),
    [
      ["Short Sleeve / M", "Black", 26.99, 12, true],
      ["Youth / XS", "Black", null, null, false],
      ["Youth / XS", "Navy", null, null, false],
    ],
  );
});

test("price_vary_on: auto = null, bos = korunur, gecersiz = hata", () => {
  const r = legacyRowFromProfile(base);
  const auto = parseProfileRow({ ...r, price_vary_on: "auto" });
  assert.ok(auto.ok && auto.input.priceVaryOn === null);
  const empty = parseProfileRow({ ...r, price_vary_on: "" });
  assert.ok(empty.ok && !("priceVaryOn" in empty.input));
  const bad = parseProfileRow({ ...r, price_vary_on: "xyz" });
  assert.ok(!bad.ok);
});

test("hatali grup / hucre girdileri Turkce hata verir", () => {
  const r = legacyRowFromProfile(base);
  const bad = parseProfileRow({ ...r, group_prices: "Nope=3", cell_prices: "Foo|Black=1", cell_costs: "yanlis", disabled_combos: "Youth / XS" });
  assert.ok(!bad.ok);
  if (!bad.ok) {
    assert.equal(bad.errors.length, 4);
    assert.ok(bad.errors.some((e) => e.startsWith("group_prices")));
  }
});

test("eski dosya (sutunlar yok): mevcut degerler korunur", () => {
  const legacy = { ...emptyProfileRow(), ...legacyRowFromProfile(base), absent: LEGACY_OPTIONAL_KEYS };
  for (const k of LEGACY_OPTIONAL_KEYS) legacy[k] = "";
  const res = parseProfileRow(legacy);
  assert.ok(res.ok);
  if (!res.ok) return;
  assert.ok(!("priceVaryOn" in res.input));
  assert.deepEqual((res.input.sizes ?? []).map((x) => x.price ?? null), [null, null, null, null]);
  const merged = preserveAbsentColumns(res.input, base, legacy.absent);
  assert.equal(merged.colors?.find((c) => c.value === "Black")?.price, 26.99);
  assert.equal(merged.cells?.length, 3);
  assert.equal(merged.cells?.[1].enabled, false);
});

test("eski dosya: grup fiyatları yalnız kip size/both iken bedenlere işlenir", () => {
  const sizePrices = (mode: string) => {
    const res = parseProfileRow({ ...legacyRowFromProfile(base), price_vary_on: mode });
    assert.ok(res.ok);
    return res.ok ? (res.input.sizes ?? []).map((x) => x.price ?? null) : [];
  };
  assert.deepEqual(sizePrices("size"), [24.99, 24.99, 29.99, null]);
  for (const mode of ["none", "color", "auto"]) assert.deepEqual(sizePrices(mode), [null, null, null, null], mode);
  // bedenin kendi fiyatı varsa grup fiyatı onu ezmez
  const own = parseProfileRow({ ...legacyRowFromProfile(base), price_vary_on: "both", size_prices: "30" });
  assert.ok(own.ok && own.input.sizes![0].price === 30 && own.input.sizes![1].price === 24.99);
});

test("sutun var ama bos: hucre ayarlari temizlenir", () => {
  const r = { ...legacyRowFromProfile(base), group_prices: "", group_costs: "", cell_prices: "", cell_costs: "", disabled_combos: "" };
  const res = parseProfileRow(r);
  assert.ok(res.ok);
  if (res.ok) {
    assert.deepEqual(res.input.cells, []);
  }
});

// --- Genel (1-3 varyasyon) biçim --------------------------------------------------------------

import { variationsInputSchema, inputToModel } from "@/lib/variations/schema";
import type { VariationModel } from "@/lib/variations/types";

const threeVars: VariationModel = {
  variations: [
    {
      name: "Size",
      isColor: false,
      values: [
        { value: "Short Sleeve / S", priceCents: 2499, costCents: 1150 },
        { value: "Short Sleeve / M" },
        { value: "Long Sleeve / S", priceCents: 2999 },
      ],
    },
    {
      name: "Color",
      isColor: true,
      values: [
        { value: "Black", shade: "dark", priceCents: 2699 },
        { value: "White", shade: "light" },
        { value: "Navy", shade: "dark", costCents: 1250 },
      ],
    },
    { name: "Style", isColor: false, values: [{ value: "Tee" }, { value: "Hoodie", priceCents: 3500 }] },
  ],
  priceMode: "all",
  combos: [
    { keys: ["Short Sleeve / M", "Black", "Tee"], priceCents: 2699, costCents: 1200 },
    { keys: ["Long Sleeve / S", "White", "Hoodie"], priceCents: null, costCents: null, enabled: false },
  ],
};
const gBase: ProfileDTO = { ...base, variationModel: threeVars };

test("genel biçim: 3 varyasyon dışa aktarma -> içe aktarma kayıpsız", () => {
  const row = rowFromProfile(gBase);
  assert.equal(row.variation_1_name, "Size");
  assert.equal(row.variation_2_is_color, "TRUE");
  assert.equal(row.variation_2_shades, "dark, light, dark");
  assert.equal(row.variation_3_values, "Tee, Hoodie");
  assert.equal(row.variation_1_value_prices, "24.99, , 29.99");
  // grup özelliği kaldırıldı: dışa aktarma/şablon/Rehber'de grup sütunu yok
  assert.equal(PROFILE_EXPORT_COLUMNS.some((c) => c.key.includes("group")), false);
  assert.equal(row.price_vary_on, "all");
  assert.equal(row.combo_prices, "Short Sleeve / M|Black|Tee=26.99");
  assert.equal(row.disabled_combos, "Long Sleeve / S|White|Hoodie");
  // Eski sütunlar boş
  assert.equal(row.sizes, "");
  assert.equal(row.light_colors, "");
  assert.ok(isGenericRow(row));

  const res = parseProfileRow(row);
  assert.ok(res.ok, JSON.stringify(res));
  if (!res.ok) return;
  const parsed = variationsInputSchema.parse(res.input.variations);
  const model = inputToModel(parsed);
  assert.deepEqual(model.variations, threeVars.variations);
  assert.equal(model.priceMode, "all");
  assert.deepEqual(model.combos, threeVars.combos);
  assert.equal(profileInputSchema.parse(res.input).variations?.variations.length, 3);
});

test("genel biçim (eski dosya): variation_N_group_prices/_costs yalnız kip o varyasyona veya tümüne göreyse değerlere işlenir", () => {
  const row = { ...rowFromProfile({ ...gBase, variationModel: { ...threeVars, combos: [] } }), variation_1_group_prices: "Short Sleeve=20", variation_1_group_costs: "Long Sleeve=9" };
  const sizeValues = (mode: string) => {
    const res = parseProfileRow({ ...row, price_vary_on: mode });
    assert.ok(res.ok, JSON.stringify(res));
    return res.ok ? res.input.variations!.variations[0].values.map((x) => [x.price ?? null, x.cost ?? null]) : [];
  };
  // Short Sleeve / S kendi fiyatını (24.99) ve maliyetini (11.5) korur; / M gruptan 20 alır; Long Sleeve / S kendi 29.99'u + grup maliyeti
  const pushed = [[24.99, 11.5], [20, null], [29.99, 9]];
  assert.deepEqual(sizeValues("all"), pushed);
  assert.deepEqual(sizeValues("variation:1"), pushed);
  for (const mode of ["none", "variation:2", "variation:3", "auto"]) {
    assert.deepEqual(sizeValues(mode), [[24.99, 11.5], [null, null], [29.99, null]], mode);
  }
});

test("genel biçim: price_vary_on dosyada 1 tabanlı (variation:3 = 3. varyasyon)", () => {
  const row = rowFromProfile({ ...gBase, variationModel: { ...threeVars, priceMode: "variation:2", combos: [] } });
  assert.equal(row.price_vary_on, "variation:3");
  const res = parseProfileRow(row);
  assert.ok(res.ok);
  if (res.ok) assert.equal(res.input.variations?.priceMode, "variation:2");
  assert.ok(!parseProfileRow({ ...row, price_vary_on: "variation:4" }).ok);
  const auto = parseProfileRow({ ...row, price_vary_on: "auto" });
  assert.ok(auto.ok && auto.input.variations?.priceMode === null);
  const none = parseProfileRow({ ...row, price_vary_on: "none" });
  assert.ok(none.ok && none.input.variations?.priceMode === "none");
});

test("genel biçim: kayıtlı kip yok (auto) gidiş-dönüş", () => {
  const row = rowFromProfile({ ...gBase, variationModel: { ...threeVars, priceMode: null, combos: [] } });
  assert.equal(row.price_vary_on, "auto");
});

test("genel biçim: hatalar Türkçe ve sütun adlı", () => {
  const row = rowFromProfile(gBase);
  const bad = parseProfileRow({
    ...row,
    variation_2_shades: "dark, blue",
    variation_1_group_prices: "Nope=3",
    combo_prices: "Foo|Black|Tee=1",
    variation_3_is_color: "TRUE",
    variation_1_value_prices: "1, 2, 3, 4",
  });
  assert.ok(!bad.ok);
  if (!bad.ok) {
    assert.ok(bad.errors.some((e) => e.startsWith("variation_2_shades")));
    assert.ok(bad.errors.some((e) => e.startsWith("variation_1_group_prices")));
    assert.ok(bad.errors.some((e) => e.startsWith("combo_prices")));
    assert.ok(bad.errors.some((e) => e.includes("only one color variation")));
    assert.ok(bad.errors.some((e) => e.startsWith("variation_1_value_prices")));
  }
  const gap = parseProfileRow({ ...row, variation_2_name: "", variation_2_values: "" });
  assert.ok(!gap.ok);
});

test("hem eski hem yeni sütun dolu: hata", () => {
  const row = { ...rowFromProfile(gBase), sizes: "S, M" };
  const res = parseProfileRow(row);
  assert.ok(!res.ok);
  if (!res.ok) assert.ok(res.errors.some((e) => e.includes("legacy")));
});

test("varyasyonsuz genel satır varyasyonları temizler", () => {
  const row = rowFromProfile({ ...base, variationModel: { variations: [], priceMode: "none", combos: [] } });
  assert.equal(row.variation_1_name, "");
  const res = parseProfileRow(row);
  assert.ok(res.ok);
  if (res.ok) assert.deepEqual(res.input.variations, { variations: [], priceMode: "none", combos: [] });
});

test("eski biçim dosya: 1. varyasyon beden, 2. renk (genel modele aynı sonuçla dönüşür)", () => {
  const legacy = legacyRowFromProfile(base);
  assert.ok(!isGenericRow(legacy));
  const res = parseProfileRow(legacy);
  assert.ok(res.ok);
  if (!res.ok) return;
  assert.equal(res.input.variations, undefined);
  const parsed = profileInputSchema.parse(res.input);
  assert.equal(parsed.sizes.length, 4);
  assert.equal(parsed.colors.length, 3);
});

test("eski biçim dosya 3 varyasyonlu profili bozacaksa uyarılır", () => {
  const legacy = legacyRowFromProfile(base);
  assert.equal(legacyImportConflict(legacy, base), null);
  assert.match(legacyImportConflict(legacy, gBase) ?? "", /3 variations/);
  assert.equal(legacyImportConflict(rowFromProfile(gBase), gBase), null);
});

test("şablon/dışa aktarma sütunlarında eski sütun yok; özet", () => {
  const keys = PROFILE_EXPORT_COLUMNS.map((c) => c.key as string);
  for (const k of ["sizes", "size_prices", "light_colors", "cell_prices"]) assert.ok(!keys.includes(k));
  for (const k of ["variation_3_name", "variation_3_values", "variation_2_shades", "combo_prices", "disabled_combos", "price_vary_on"]) assert.ok(keys.includes(k));
  assert.equal(profileRowSummary(rowFromProfile(gBase)), "$24.99 · 3 Size × 3 Color × 2 Style");
  assert.equal(profileRowSummary(legacyRowFromProfile(base)), "$24.99 · 4 beden · 3 renk");
});

test("catalog_style: disa aktar / ice aktar gidis-donus; sutun yoksa mevcut korunur, bos hucre temizler", () => {
  const withStyle = { ...base, catalogStyle: "cc-1717" };
  const row = rowFromProfile(withStyle);
  assert.equal(row.catalog_style, "cc-1717");
  const res = parseProfileRow({ ...emptyProfileRow(), ...row });
  assert.ok(res.ok, JSON.stringify(res));
  if (res.ok) assert.equal(res.input.catalogStyle, "cc-1717");
  // bos hucre: temizle (null)
  const cleared = parseProfileRow({ ...emptyProfileRow(), ...row, catalog_style: "" });
  assert.ok(cleared.ok);
  if (cleared.ok) assert.equal(cleared.input.catalogStyle, null);
  // sutun hic yok (eski dosya): undefined = mevcut deger korunur
  const absent = parseProfileRow({ ...emptyProfileRow(), ...row, absent: ["catalog_style"] });
  assert.ok(absent.ok);
  if (absent.ok) assert.equal(absent.input.catalogStyle, undefined);
  // gecersiz bicimli model kimligi reddedilir (varligi kaydederken denetlenir)
  assert.ok(!parseProfileRow({ ...emptyProfileRow(), ...row, catalog_style: "../x" }).ok);
});

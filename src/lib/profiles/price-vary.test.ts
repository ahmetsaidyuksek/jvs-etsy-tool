// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/profiles/price-vary.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertAtLeastOneEnabled,
  countEnabledCombos,
  inferListingPriceVaryOn,
  inferPriceVaryOnFromGrid,
  ListingValidationError,
  parsePriceMatrix,
  normalizePriceMatrix,
} from "@/lib/listing-types";
import { buildProfilePricing, type PricingProfile } from "./build-listing";
import { effectiveCell, enabledCount, inferPriceVaryOn, isCellEnabled, listCells, setCellsEnabled } from "./matrix";
import {
  listSizeGroups,
  parseCellOverrides,
  parseColorOptions,
  parseSizeGroupPrices,
  profileInputSchema,
  sanitizeSizeGroupPrices,
  sizeGroupOf,
} from "./types";

const base = (over: Partial<PricingProfile> = {}): PricingProfile => ({
  price: 2000,
  baseCostCents: 800,
  sizeName: "Size",
  sizes: [
    { value: "Short Sleeve / S", priceCents: null, costCents: null },
    { value: "Short Sleeve / XL", priceCents: 2500, costCents: 900 },
    { value: "Long Sleeve / S", priceCents: null, costCents: null },
  ],
  colorName: "Color",
  colors: [
    { value: "White", shade: "light" },
    { value: "Black", shade: "dark", priceCents: 2200, costCents: 850 },
  ],
  cellOverrides: [],
  ...over,
});

test("sizeGroupOf: ' / ' öncesi; yoksa null", () => {
  assert.equal(sizeGroupOf("Short Sleeve / S"), "Short Sleeve");
  assert.equal(sizeGroupOf("  Youth S. Sleeve / XS"), "Youth S. Sleeve");
  assert.equal(sizeGroupOf("XL"), null);
  assert.equal(sizeGroupOf(" / S"), null);
  assert.deepEqual(listSizeGroups(base().sizes), ["Short Sleeve", "Long Sleeve"]);
});

test("grup fiyatları: ayrıştırma ve temizleme", () => {
  const parsed = parseSizeGroupPrices(
    JSON.stringify([
      { group: "A", priceCents: 2500, costCents: null },
      { group: "A", priceCents: 1, costCents: null },
      { group: "B", priceCents: null, costCents: null },
      { group: "C", priceCents: 0, costCents: 700 },
      { nope: 1 },
    ]),
  );
  assert.deepEqual(parsed, [
    { group: "A", priceCents: 2500, costCents: null },
    { group: "C", priceCents: null, costCents: 700 },
  ]);
  assert.deepEqual(sanitizeSizeGroupPrices(parsed, [{ value: "A / S" }]), [{ group: "A", priceCents: 2500, costCents: null }]);
  assert.deepEqual(parseSizeGroupPrices("bozuk"), []);
});

test("renk fiyatları geriye uyumlu ayrıştırılır", () => {
  assert.deepEqual(parseColorOptions('[{"value":"Red","shade":"dark"}]'), [{ value: "Red", shade: "dark" }]);
  assert.deepEqual(parseColorOptions('[{"value":"Red","shade":"dark","priceCents":2300,"costCents":0}]'), [
    { value: "Red", shade: "dark", priceCents: 2300, costCents: 0 },
  ]);
});

test("kip: eski (null) = hücre > beden > baz; renk ve grup fiyatı yok sayılır", () => {
  const p = base({
    sizeGroupPrices: [{ group: "Long Sleeve", priceCents: 2800, costCents: null }],
    cellOverrides: [{ size: "Short Sleeve / S", color: "White", priceCents: 3100, costCents: null }],
  });
  assert.equal(effectiveCell(p, "Short Sleeve / S", "White").priceCents, 3100);
  assert.equal(effectiveCell(p, "Short Sleeve / S", "White").priceOverridden, true);
  assert.equal(effectiveCell(p, "Short Sleeve / XL", "Black").priceCents, 2500);
  assert.equal(effectiveCell(p, "Long Sleeve / S", "Black").priceCents, 2000);
});

test("kip none: her yerde baz fiyat/maliyet", () => {
  const p = base({ priceVaryOn: "none", cellOverrides: [{ size: "Short Sleeve / S", color: "White", priceCents: 3100, costCents: 1 }] });
  for (const c of listCells(p, p.colors)) {
    assert.equal(c.priceCents, 2000);
    assert.equal(c.costCents, 800);
  }
});

test("kip size: beden > grup > baz, renklerde aynı", () => {
  const p = base({
    priceVaryOn: "size",
    sizeGroupPrices: [
      { group: "Long Sleeve", priceCents: 2800, costCents: 950 },
      { group: "Short Sleeve", priceCents: 2300, costCents: null },
    ],
  });
  const price = (s: string, c: string) => effectiveCell(p, s, c).priceCents;
  assert.equal(price("Short Sleeve / XL", "White"), 2500);
  assert.equal(price("Short Sleeve / S", "White"), 2300);
  assert.equal(price("Long Sleeve / S", "Black"), 2800);
  assert.equal(price("Long Sleeve / S", "White"), 2800);
  assert.equal(effectiveCell(p, "Long Sleeve / S", "White").costCents, 950);
  assert.equal(effectiveCell(p, "Short Sleeve / S", "White").costCents, 800);
});

test("kip color: renk > baz, bedenlerde aynı", () => {
  const p = base({ priceVaryOn: "color", cellOverrides: [{ size: "Short Sleeve / S", color: "Black", priceCents: 9900, costCents: null }] });
  assert.equal(effectiveCell(p, "Short Sleeve / XL", "Black").priceCents, 2200);
  assert.equal(effectiveCell(p, "Long Sleeve / S", "Black").priceCents, 2200);
  assert.equal(effectiveCell(p, "Short Sleeve / S", "Black").priceCents, 2200);
  assert.equal(effectiveCell(p, "Short Sleeve / S", "White").priceCents, 2000);
  assert.equal(effectiveCell(p, "Short Sleeve / S", "Black").costCents, 850);
});

test("kip both: hücre > beden > grup > renk > baz", () => {
  const p = base({
    priceVaryOn: "both",
    sizeGroupPrices: [{ group: "Long Sleeve", priceCents: 2800, costCents: null }],
    cellOverrides: [{ size: "Short Sleeve / XL", color: "Black", priceCents: 3300, costCents: null }],
  });
  assert.equal(effectiveCell(p, "Short Sleeve / XL", "Black").priceCents, 3300);
  assert.equal(effectiveCell(p, "Short Sleeve / XL", "White").priceCents, 2500);
  assert.equal(effectiveCell(p, "Long Sleeve / S", "Black").priceCents, 2800);
  assert.equal(effectiveCell(p, "Short Sleeve / S", "Black").priceCents, 2200);
  assert.equal(effectiveCell(p, "Short Sleeve / S", "White").priceCents, 2000);
});

test("kip çıkarımı: 4 durum + eski (null)", () => {
  const sizes = [
    { value: "S", priceCents: null, costCents: null },
    { value: "M", priceCents: null, costCents: null },
  ];
  const colors = [
    { value: "A", shade: "light" as const },
    { value: "B", shade: "dark" as const },
  ];
  const mk = (over: Partial<PricingProfile>): PricingProfile => base({ sizes, colors, ...over });
  const cell = (size: string, color: string, priceCents: number, enabled?: boolean) => ({
    size,
    color,
    priceCents,
    costCents: null,
    ...(enabled === false ? { enabled: false } : {}),
  });
  assert.equal(inferPriceVaryOn(mk({})), "none");
  assert.equal(inferPriceVaryOn(mk({ sizes: [sizes[0], { value: "M", priceCents: 2300, costCents: null }] })), "size");
  assert.equal(inferPriceVaryOn(mk({ cellOverrides: [cell("S", "B", 2300), cell("M", "B", 2300)] })), "color");
  assert.equal(inferPriceVaryOn(mk({ cellOverrides: [cell("S", "B", 2300)] })), "both");
  // Devre dışı hücreler çıkarımda sayılmaz
  assert.equal(inferPriceVaryOn(mk({ cellOverrides: [cell("S", "B", 2300, false)] })), "none");
  // Eski (null) kipte renk fiyatı yok sayılır
  assert.equal(inferPriceVaryOn(mk({ colors: [colors[0], { value: "B", shade: "dark", priceCents: 2300 }] })), "none");
  assert.equal(inferPriceVaryOnFromGrid([]), "none");
});

test("ilan kipi çıkarımı (priceMatrix)", () => {
  const m = (rows: [string, string, number, boolean?][]) =>
    rows.map(([a, b, priceCents, en]) => ({ keys: [a, b], priceCents, ...(en === false ? { enabled: false } : {}) }));
  assert.equal(inferListingPriceVaryOn(m([["S", "A", 2000], ["S", "B", 2000], ["M", "A", 2000], ["M", "B", 2000]])), "none");
  assert.equal(inferListingPriceVaryOn(m([["S", "A", 2000], ["S", "B", 2000], ["M", "A", 2500], ["M", "B", 2500]])), "size");
  assert.equal(inferListingPriceVaryOn(m([["S", "A", 2000], ["S", "B", 2300], ["M", "A", 2000], ["M", "B", 2300]])), "color");
  assert.equal(inferListingPriceVaryOn(m([["S", "A", 2000], ["S", "B", 2300], ["M", "A", 2500], ["M", "B", 2300]])), "both");
  assert.equal(inferListingPriceVaryOn(m([["S", "A", 2000], ["S", "B", 9999, false], ["M", "A", 2000], ["M", "B", 2000]])), "none");
  assert.equal(inferListingPriceVaryOn([{ keys: ["S"], priceCents: 1 }, { keys: ["M"], priceCents: 2 }]), "size");
  assert.equal(inferListingPriceVaryOn([{ keys: ["A"], priceCents: 1 }, { keys: ["B"], priceCents: 2 }], "color"), "color");
});

test("etkin/devre dışı yardımcıları", () => {
  let o = parseCellOverrides("[]");
  o = setCellsEnabled(o, [{ size: "S", color: "A" }, { size: "S", color: "B" }], false);
  assert.equal(isCellEnabled(o, "S", "A"), false);
  assert.equal(isCellEnabled(o, "M", "A"), true);
  assert.equal(o.length, 2);
  const sizes = [{ value: "S" }, { value: "M" }];
  const colors = [{ value: "A" }, { value: "B" }];
  assert.equal(enabledCount(sizes, colors, o), 2);
  assert.equal(enabledCount(sizes, colors, [...o, { size: "Z", color: "Z", priceCents: null, costCents: null, enabled: false }]), 2);
  // Fiyatı olan hücre yeniden etkinleştirilince ayar kalır, boş olan silinir
  o = [{ size: "S", color: "A", priceCents: 2500, costCents: null, enabled: false }, ...o.slice(1)];
  const re = setCellsEnabled(o, [{ size: "S", color: "A" }, { size: "S", color: "B" }], true);
  assert.deepEqual(re, [{ size: "S", color: "A", priceCents: 2500, costCents: null }]);
  assert.equal(enabledCount([], [], []), 1);
  assert.equal(enabledCount([], colors, [{ size: "", color: "A", priceCents: null, costCents: null, enabled: false }]), 1);
  assert.deepEqual(parseCellOverrides('[{"size":"S","color":"A","enabled":false}]'), [
    { size: "S", color: "A", priceCents: null, costCents: null, enabled: false },
  ]);
  assert.deepEqual(parseCellOverrides('[{"size":"S","color":"A"}]'), []);
});

test("profil -> ilan fiyat tablosu: kip, fiyatlar ve enabled bayrakları kopyalanır", () => {
  const off = (size: string, color: string) => ({ size, color, priceCents: null, costCents: null, enabled: false });
  const p = base({ priceVaryOn: "size", cellOverrides: [off("Short Sleeve / S", "Black")] });
  const d = buildProfilePricing(p, "any");
  assert.equal(d.priceVaryOn, "size");
  assert.equal(d.priceMatrix.length, 6);
  assert.deepEqual(d.priceMatrix.filter((e) => e.enabled === false).map((e) => e.keys), [["Short Sleeve / S", "Black"]]);
  assert.equal(d.priceMatrix.every((e) => e.enabled === false || !("enabled" in e)), true);
  const dark = buildProfilePricing(p, "light");
  assert.deepEqual([...new Set(dark.priceMatrix.map((e) => e.keys[1]))], ["Black"]);
  assert.equal(buildProfilePricing(base(), "any").priceVaryOn, null);
  // En düşük fiyat devre dışı kombinasyonları saymaz
  const q = buildProfilePricing(
    base({
      priceVaryOn: "size",
      cellOverrides: [off("Short Sleeve / S", "White"), off("Short Sleeve / S", "Black"), off("Long Sleeve / S", "White"), off("Long Sleeve / S", "Black")],
    }),
    "any",
  );
  assert.equal(q.priceCents, 2500);
});

test("ilan matrisi: enabled yalnızca false iken yazılır/okunur", () => {
  assert.deepEqual(normalizePriceMatrix([{ keys: ["S"], priceCents: 2000, enabled: true }, { keys: ["M"], priceCents: 2000, enabled: false }]), [
    { keys: ["S"], priceCents: 2000 },
    { keys: ["M"], priceCents: 2000, enabled: false },
  ]);
  assert.deepEqual(parsePriceMatrix('[{"keys":["S"],"priceCents":2000,"enabled":true},{"keys":["M"],"priceCents":2000,"enabled":false}]'), [
    { keys: ["S"], priceCents: 2000 },
    { keys: ["M"], priceCents: 2000, enabled: false },
  ]);
});

test("en az bir etkin kombinasyon: ilan", () => {
  const vars = [
    { propertyName: "Size", value: "S", isEnabled: true },
    { propertyName: "Size", value: "M", isEnabled: true },
    { propertyName: "Color", value: "A", isEnabled: true },
  ];
  assert.equal(countEnabledCombos(vars, []), 2);
  const offAll = [
    { keys: ["S", "A"], priceCents: 2000, enabled: false },
    { keys: ["M", "A"], priceCents: 2000, enabled: false },
  ];
  assert.equal(countEnabledCombos(vars, offAll), 0);
  assert.throws(() => assertAtLeastOneEnabled(vars, offAll), (e: unknown) => e instanceof ListingValidationError && /etkin/.test((e as Error).message));
  assert.throws(() => assertAtLeastOneEnabled(vars.map((v) => ({ ...v, isEnabled: false })), []), ListingValidationError);
  assert.doesNotThrow(() => assertAtLeastOneEnabled(vars, offAll.slice(1)));
  assert.doesNotThrow(() => assertAtLeastOneEnabled([], []));
});

const baseInput = {
  name: "P",
  description: "d",
  price: 20,
  sizes: [{ value: "S" }, { value: "M" }],
  colors: [{ value: "A", shade: "light" as const }],
};

test("en az bir etkin kombinasyon: profil şeması", () => {
  assert.equal(profileInputSchema.safeParse(baseInput).success, true);
  const allOff = [
    { size: "S", color: "A", enabled: false },
    { size: "M", color: "A", enabled: false },
  ];
  const r = profileInputSchema.safeParse({ ...baseInput, cells: allOff });
  assert.equal(r.success, false);
  if (!r.success) assert.match(r.error.issues[0].message, /etkin/);
  assert.equal(profileInputSchema.safeParse({ ...baseInput, cells: allOff.slice(1) }).success, true);
  // Var olmayan beden/renge ait devre dışı satırlar sayılmaz
  assert.equal(profileInputSchema.safeParse({ ...baseInput, cells: [{ size: "Z", color: "A", enabled: false }] }).success, true);
  assert.equal(
    profileInputSchema.safeParse({
      ...baseInput,
      priceVaryOn: "both",
      sizeGroups: [{ group: "G", price: 25 }],
      colors: [{ value: "A", shade: "dark", price: 22, cost: 8 }],
    }).success,
    true,
  );
  assert.equal(profileInputSchema.safeParse({ ...baseInput, priceVaryOn: "xyz" }).success, false);
});

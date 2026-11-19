// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/profiles/columns.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseProfileRow, preserveAbsentColumns, rowFromProfile, emptyProfileRow, LEGACY_OPTIONAL_KEYS } from "./columns";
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
  sizeGroupPrices: [
    { group: "Short Sleeve", priceCents: 2499, costCents: 1150 },
    { group: "Long Sleeve", priceCents: 2999, costCents: null },
  ],
  baseCostCents: null,
  buyerShippingCents: null,
  notes: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const base: ProfileDTO = { ...base0, variationModel: legacyToModel(base0) };

test("fiyatlandirma sutunlari tam gidis-donus", () => {
  const row = rowFromProfile(base);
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
  assert.deepEqual(input.sizeGroups, [
    { group: "Short Sleeve", price: 24.99, cost: 11.5 },
    { group: "Long Sleeve", price: 29.99, cost: null },
  ]);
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
  const r = rowFromProfile(base);
  const auto = parseProfileRow({ ...r, price_vary_on: "auto" });
  assert.ok(auto.ok && auto.input.priceVaryOn === null);
  const empty = parseProfileRow({ ...r, price_vary_on: "" });
  assert.ok(empty.ok && !("priceVaryOn" in empty.input));
  const bad = parseProfileRow({ ...r, price_vary_on: "xyz" });
  assert.ok(!bad.ok);
});

test("hatali grup / hucre girdileri Turkce hata verir", () => {
  const r = rowFromProfile(base);
  const bad = parseProfileRow({ ...r, group_prices: "Nope=3", cell_prices: "Foo|Black=1", cell_costs: "yanlis", disabled_combos: "Youth / XS" });
  assert.ok(!bad.ok);
  if (!bad.ok) {
    assert.equal(bad.errors.length, 4);
    assert.ok(bad.errors.some((e) => e.startsWith("group_prices")));
  }
});

test("eski dosya (sutunlar yok): mevcut degerler korunur", () => {
  const legacy = { ...emptyProfileRow(), ...rowFromProfile(base), absent: LEGACY_OPTIONAL_KEYS };
  for (const k of LEGACY_OPTIONAL_KEYS) legacy[k] = "";
  const res = parseProfileRow(legacy);
  assert.ok(res.ok);
  if (!res.ok) return;
  assert.ok(!("priceVaryOn" in res.input));
  assert.ok(res.input.sizeGroups === undefined);
  const merged = preserveAbsentColumns(res.input, base, legacy.absent);
  assert.equal(merged.colors?.find((c) => c.value === "Black")?.price, 26.99);
  assert.equal(merged.cells?.length, 3);
  assert.equal(merged.cells?.[1].enabled, false);
});

test("sutun var ama bos: grup/hucre ayarlari temizlenir", () => {
  const r = { ...rowFromProfile(base), group_prices: "", group_costs: "", cell_prices: "", cell_costs: "", disabled_combos: "" };
  const res = parseProfileRow(r);
  assert.ok(res.ok);
  if (res.ok) {
    assert.deepEqual(res.input.sizeGroups, []);
    assert.deepEqual(res.input.cells, []);
  }
});

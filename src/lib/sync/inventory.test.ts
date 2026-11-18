// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sync/inventory.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ListingDTO, PriceMatrixEntry, PriceVaryOn } from "@/lib/listing-types";
import { SyncError } from "./errors";
import { buildInventory, identifyAxes } from "./inventory";

const SIZES = ["S", "M"];
const COLORS = ["White", "Black"];

function listing(over: {
  mode?: PriceVaryOn | null;
  price: (s: string, c: string) => number;
  off?: string[];
  varOff?: string[];
  props?: [string, string];
}): ListingDTO {
  const [sn, cn] = over.props ?? ["Size", "Color"];
  const matrix: PriceMatrixEntry[] = SIZES.flatMap((s) =>
    COLORS.map((c) => ({
      keys: [s, c],
      priceCents: over.price(s, c),
      ...(over.off?.includes(`${s}/${c}`) ? { enabled: false } : {}),
    })),
  );
  const v = (id: string, propertyName: string, value: string) => ({
    id,
    propertyName,
    value,
    price: null,
    quantity: null,
    sku: null,
    isEnabled: !over.varOff?.includes(value),
  });
  return {
    price: 2000,
    quantity: 5,
    sku: "SKU1",
    priceMatrix: matrix,
    priceVaryOn: over.mode ?? null,
    variations: [...SIZES.map((x, i) => v(`s${i}`, sn, x)), ...COLORS.map((x, i) => v(`c${i}`, cn, x))],
  } as unknown as ListingDTO;
}

const bySize = (s: string) => (s === "S" ? 2000 : 2500);
const byColor = (_s: string, c: string) => (c === "White" ? 2000 : 2300);
const both = (s: string, c: string) => bySize(s) + (c === "Black" ? 300 : 0);

test("kip none: price_on_property boş", () => {
  const inv = buildInventory(listing({ mode: "none", price: () => 2000 }), 77);
  assert.deepEqual(inv.price_on_property, []);
  assert.equal(inv.products.length, 4);
});

test("kip size: yalnız beden özelliği (513)", () => {
  assert.deepEqual(buildInventory(listing({ mode: "size", price: bySize }), 77).price_on_property, [513]);
});

test("kip color: yalnız renk özelliği (514)", () => {
  assert.deepEqual(buildInventory(listing({ mode: "color", price: byColor }), 77).price_on_property, [514]);
});

test("kip both: her iki özellik", () => {
  assert.deepEqual(buildInventory(listing({ mode: "both", price: both }), 77).price_on_property, [513, 514]);
});

test("açık kip fiyat farkı olmasa bile uygulanır (size)", () => {
  assert.deepEqual(buildInventory(listing({ mode: "size", price: () => 2000 }), 77).price_on_property, [513]);
});

test("tutarsızlık: kip none iken farklı fiyat -> Türkçe SyncError, ilk çakışma", () => {
  assert.throws(
    () => buildInventory(listing({ mode: "none", price: bySize }), 77),
    (e: unknown) => e instanceof SyncError && /Değişmesin/.test(e.message) && /S \/ White/.test(e.message) && /M \/ White/.test(e.message),
  );
});

test("tutarsızlık: kip size iken renge göre fark; kip color iken bedene göre fark", () => {
  assert.throws(
    () => buildInventory(listing({ mode: "size", price: byColor }), 77),
    (e: unknown) => e instanceof SyncError && /Bedene göre/.test(e.message) && /\$20\.00/.test(e.message) && /\$23\.00/.test(e.message),
  );
  assert.throws(
    () => buildInventory(listing({ mode: "color", price: bySize }), 77),
    (e: unknown) => e instanceof SyncError && /Renge göre/.test(e.message),
  );
});

test("kip null: eski çıkarım aynen", () => {
  assert.deepEqual(buildInventory(listing({ mode: null, price: bySize }), 77).price_on_property, [513]);
  assert.deepEqual(buildInventory(listing({ mode: null, price: byColor }), 77).price_on_property, [514]);
  assert.deepEqual(buildInventory(listing({ mode: null, price: both }), 77).price_on_property, [513, 514]);
  assert.deepEqual(buildInventory(listing({ mode: null, price: () => 2000 }), 77).price_on_property, []);
});

test("özellik adları: sıra ve opts ile eşleme", () => {
  assert.deepEqual(identifyAxes([{ name: "Size" }, { name: "Color" }]), { size: 0, color: 1 });
  assert.deepEqual(identifyAxes([{ name: "Color" }]), { color: 0 });
  assert.deepEqual(identifyAxes([{ name: "Beden" }]), { size: 0 });
  assert.deepEqual(
    identifyAxes([{ name: "Renk" }, { name: "Beden" }], { sizePropertyName: "beden", colorPropertyName: "renk" }),
    { size: 1, color: 0 },
  );
  // Özel adlı özellikler konumla eşlenir
  assert.deepEqual(buildInventory(listing({ mode: "size", price: bySize, props: ["Fit", "Shade"] }), 77).price_on_property, [513]);
  // Tek özellik: kip hangisi olursa olsun o özellik
  const full = listing({ mode: "color", price: () => 2000 });
  const single = {
    ...full,
    variations: full.variations.filter((x) => x.propertyName === "Color"),
    priceMatrix: [
      { keys: ["White"], priceCents: 2000 },
      { keys: ["Black"], priceCents: 2000 },
    ],
  } as ListingDTO;
  assert.deepEqual(buildInventory(single, 77).price_on_property, [513]);
});

test("is_enabled: matris bayrağı VE değer isEnabled", () => {
  const inv = buildInventory(listing({ mode: "size", price: bySize, off: ["S/Black"], varOff: ["M"] }), 77);
  const en = inv.products.map((p) => [p.property_values.map((x) => x.values[0]).join("/"), p.offerings[0].is_enabled]);
  assert.deepEqual(en, [
    ["S/White", true],
    ["S/Black", false],
    ["M/White", false],
    ["M/Black", false],
  ]);
});

test("normalizeOnProperty ile birlikte: price_on tam ise diğer boş olmayanlar tam olur", () => {
  const l = listing({ mode: "both", price: both });
  l.variations = l.variations.map((x) => (x.value === "S" ? { ...x, quantity: 3 } : x));
  const inv = buildInventory(l, 77);
  assert.deepEqual(inv.price_on_property, [513, 514]);
  assert.deepEqual(inv.quantity_on_property, [513, 514]);
});

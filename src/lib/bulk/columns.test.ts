import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ListingDTO } from "@/lib/listing-types";
import { COLUMN_KEYS, emptyRow, rowFromListing, rowToListingInput, validateRow, type BulkRow } from "./columns";

const row = (o: Partial<BulkRow>): BulkRow => ({
  ...emptyRow(),
  sku: "TEE-1",
  title: "Retro Tee",
  description: "desc",
  price: "20",
  ...o,
});
const errs = (o: Partial<BulkRow>) => {
  const r = row(o);
  return validateRow(r, [r]);
};

describe("toplu duzenleme: 3 varyasyon", () => {
  it("sutunlar var", () => {
    assert.ok(COLUMN_KEYS.includes("variation_3_name"));
    assert.ok(COLUMN_KEYS.includes("variation_3_values"));
  });

  it("uc varyasyon ListingInput'a cevrilir (fiyat yalniz 1. varyasyonda)", () => {
    const input = rowToListingInput(
      row({
        variation_1_name: "Size",
        variation_1_values: "S, M",
        variation_1_prices: "20, 24",
        variation_2_name: "Color",
        variation_2_values: "Black, White",
        variation_3_name: "Style",
        variation_3_values: "Tee, Hoodie",
      }),
    );
    assert.deepEqual(
      input.variations?.map((v) => [v.propertyName, v.value, v.price ?? null]),
      [
        ["Size", "S", 20],
        ["Size", "M", 24],
        ["Color", "Black", null],
        ["Color", "White", null],
        ["Style", "Tee", null],
        ["Style", "Hoodie", null],
      ],
    );
    assert.deepEqual(errs({ variation_1_name: "Size", variation_1_values: "S, M", variation_2_name: "Color", variation_2_values: "A", variation_3_name: "Style", variation_3_values: "T" }), {});
  });

  it("3. varyasyon dogrulamasi: ad/deger/benzersizlik", () => {
    assert.match(errs({ variation_3_values: "A" }).variation_3_name ?? "", /name/i);
    assert.match(errs({ variation_3_name: "Style" }).variation_3_values ?? "", /required/);
    assert.match(errs({ variation_3_name: "x".repeat(21), variation_3_values: "A" }).variation_3_name ?? "", /20/);
    assert.match(errs({ variation_3_name: "Style", variation_3_values: "A (B)" }).variation_3_values ?? "", /parentheses/);
    assert.match(errs({ variation_3_name: "Style", variation_3_values: "A, A" }).variation_3_values ?? "", /unique/);
    assert.match(
      errs({ variation_1_name: "Size", variation_1_values: "S", variation_3_name: "size", variation_3_values: "A" }).variation_3_name ?? "",
      /different/,
    );
  });

  it("urun siniri: 3 varyasyonda 2500, aksi halde 400", () => {
    const v = (n: number) => Array.from({ length: n }, (_, i) => `v${i + 1}`).join(", ");
    // 20 x 20 x 6 = 2400 -> 3 varyasyonda gecerli
    assert.equal(
      errs({ variation_1_name: "A", variation_1_values: v(20), variation_2_name: "B", variation_2_values: v(20), variation_3_name: "C", variation_3_values: v(6) }).variation_1_values,
      undefined,
    );
    // 20 x 25 = 500 -> 2 varyasyonda gecersiz
    assert.match(errs({ variation_1_name: "A", variation_1_values: v(20), variation_2_name: "B", variation_2_values: v(25) }).variation_1_values ?? "", /400/);
    // 20 x 20 x 7 = 2800 -> 3 varyasyonda da gecersiz
    assert.match(
      errs({ variation_1_name: "A", variation_1_values: v(20), variation_2_name: "B", variation_2_values: v(20), variation_3_name: "C", variation_3_values: v(7) }).variation_1_values ?? "",
      /2500/,
    );
  });

  it("rowFromListing uc ozelligi sutunlara koyar ve geri cevrilir", () => {
    const mk = (propertyName: string, value: string, price: number | null = null) => ({
      id: `${propertyName}${value}`,
      propertyName,
      value,
      price,
      quantity: null,
      sku: null,
      isEnabled: true,
    });
    const dto = {
      sku: "X",
      title: "T",
      description: "D",
      price: 2000,
      quantity: 1,
      tags: [],
      materials: [],
      taxonomyId: null,
      whoMade: "someone_else",
      whenMade: "made_to_order",
      isDigital: false,
      state: "draft",
      shippingProfileId: null,
      returnPolicyId: null,
      productionPartnerIds: [],
      adsEnabled: false,
      images: [],
      variations: [mk("Color", "Black"), mk("Color", "White"), mk("Size", "S", 2000), mk("Size", "M", 2400), mk("Style", "Tee")],
    } as unknown as ListingDTO;
    const r = rowFromListing(dto);
    // Fiyatli ozellik (Size) 1. sutuna alinir
    assert.equal(r.variation_1_name, "Size");
    assert.equal(r.variation_1_prices, "20.00, 24.00");
    assert.equal(r.variation_2_name, "Color");
    assert.equal(r.variation_3_name, "Style");
    assert.equal(r.variation_3_values, "Tee");
    const back = rowToListingInput(r);
    assert.equal(back.variations?.length, 5);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ListingDTO, ListingVariationDTO, PriceMatrixEntry } from "@/lib/listing-types";
import { buildInventory } from "@/lib/sync/inventory";
import { listingToModel, modelToListingParts } from "@/lib/variations/listing";
import { addValuesTo, addVariation, comboStats, updateVariation } from "@/components/profiles/variation-state";
import { emptyVarState, extrasErrors, initialVarState, setExtra, updateVarForm, varStateForSave, varStateProblem } from "./listing-variation-state";

let n = 0;
const row = (propertyName: string, value: string, extra: Partial<ListingVariationDTO> = {}): ListingVariationDTO => ({
  id: `r${++n}`,
  propertyName,
  value,
  price: null,
  quantity: null,
  sku: null,
  isEnabled: true,
  ...extra,
});

type L = Pick<ListingDTO, "variations" | "priceMatrix" | "priceVaryOn" | "price">;
const listing = (variations: ListingVariationDTO[], priceMatrix: PriceMatrixEntry[], priceVaryOn: ListingDTO["priceVaryOn"], price = 2000): L => ({
  variations,
  priceMatrix,
  priceVaryOn,
  price,
});

const toRows = (vs: ListingVariationDTO[]) => vs.map((v) => ({ propertyName: v.propertyName, value: v.value, price: v.price, isEnabled: v.isEnabled }));

describe("listingToModel / modelToListingParts", () => {
  it("iki varyasyon, 'both' kipi: matris aynen geri yazilir", () => {
    const vs = [row("Size", "S"), row("Size", "M"), row("Color", "Black"), row("Color", "White")];
    const matrix: PriceMatrixEntry[] = [
      { keys: ["S", "Black"], priceCents: 2000 },
      { keys: ["S", "White"], priceCents: 2100 },
      { keys: ["M", "Black"], priceCents: 2500, enabled: false },
      { keys: ["M", "White"], priceCents: 2600 },
    ];
    const m = listingToModel({ rows: toRows(vs), priceMatrix: matrix, priceVaryOn: "both", priceCents: 2000 });
    assert.equal(m.priceMode, "all");
    const p = modelToListingParts(m, 2000);
    assert.deepEqual(p.priceMatrix, matrix);
    assert.equal(p.priceVaryOn, "both");
    assert.equal(p.minPriceCents, 2000);
  });

  it("'size' kipi: beden fiyatlari matristen okunur ve geri yazilir", () => {
    const vs = [row("Size", "S"), row("Size", "M"), row("Color", "Black"), row("Color", "White")];
    const matrix: PriceMatrixEntry[] = [
      { keys: ["S", "Black"], priceCents: 2000 },
      { keys: ["S", "White"], priceCents: 2000 },
      { keys: ["M", "Black"], priceCents: 2400 },
      { keys: ["M", "White"], priceCents: 2400 },
    ];
    const m = listingToModel({ rows: toRows(vs), priceMatrix: matrix, priceVaryOn: "size", priceCents: 2000 });
    assert.equal(m.priceMode, "variation:0");
    assert.equal(m.variations[0].values[1].priceCents, 2400);
    assert.deepEqual(modelToListingParts(m, 2000).priceMatrix, matrix);
  });

  it("kayitli kip yoksa fiyatlardan cikarilir", () => {
    const vs = [row("Size", "S"), row("Size", "M"), row("Color", "Black")];
    const matrix: PriceMatrixEntry[] = [
      { keys: ["S", "Black"], priceCents: 2000 },
      { keys: ["M", "Black"], priceCents: 2400 },
    ];
    const m = listingToModel({ rows: toRows(vs), priceMatrix: matrix, priceVaryOn: null, priceCents: 2000 });
    assert.equal(m.priceMode, "variation:0");
  });

  it("eski deger duzeyi isEnabled=false kapali kombinasyona acilir", () => {
    const vs = [row("Size", "S"), row("Size", "M", { isEnabled: false }), row("Color", "Black"), row("Color", "White")];
    const m = listingToModel({ rows: toRows(vs), priceMatrix: [], priceVaryOn: "none", priceCents: 2000 });
    const p = modelToListingParts(m, 2000);
    assert.equal(p.priceMatrix.filter((e) => e.enabled === false).length, 2);
    assert.ok(p.priceMatrix.every((e) => e.keys[0] !== "M" || e.enabled === false));
  });

  it("3 varyasyon: 'variation:2' kipi ve buildInventory ile tutarli", () => {
    const vs = [
      row("Size", "S"),
      row("Size", "M"),
      row("Color", "Black"),
      row("Color", "White"),
      row("Style", "Tee"),
      row("Style", "Hoodie"),
    ];
    const matrix: PriceMatrixEntry[] = [];
    for (const s of ["S", "M"]) for (const c of ["Black", "White"]) for (const [t, p] of [["Tee", 2000], ["Hoodie", 3500]] as const) matrix.push({ keys: [s, c, t], priceCents: p });
    const m = listingToModel({ rows: toRows(vs), priceMatrix: matrix, priceVaryOn: "variation:2", priceCents: 2000 });
    assert.equal(m.variations.length, 3);
    assert.equal(m.priceMode, "variation:2");
    assert.equal(m.variations[2].values[1].priceCents, 3500);
    const parts = modelToListingParts(m, 2000);
    assert.deepEqual(parts.priceMatrix, matrix);
    assert.equal(parts.priceVaryOn, "variation:2");
    const dto = {
      price: 2000,
      quantity: 5,
      sku: null,
      priceMatrix: parts.priceMatrix,
      priceVaryOn: parts.priceVaryOn,
      variations: parts.rows.map((r, i) => ({ id: `x${i}`, ...r, price: null, quantity: null, sku: null, isEnabled: true })),
    } as unknown as ListingDTO;
    const inv = buildInventory(dto, null);
    assert.equal(inv.products.length, 8);
    assert.deepEqual(inv.price_on_property, [516]);
  });

  it("'all' kipinde 3 varyasyon: tum ozellikler price_on_property", () => {
    const vs = [row("A", "1"), row("A", "2"), row("B", "x"), row("C", "y")];
    const m = listingToModel({ rows: toRows(vs), priceMatrix: [{ keys: ["1", "x", "y"], priceCents: 3000 }], priceVaryOn: "both", priceCents: 2000 });
    const parts = modelToListingParts(m, 2000);
    assert.equal(parts.priceMatrix.length, 2);
    assert.equal(parts.priceMatrix.find((e) => e.keys[0] === "1")?.priceCents, 3000);
    assert.equal(parts.priceMatrix.find((e) => e.keys[0] === "2")?.priceCents, 2000);
    assert.equal(parts.minPriceCents, 2000);
  });

  it("varyasyonsuz ilan", () => {
    const m = listingToModel({ rows: [], priceMatrix: [], priceVaryOn: null, priceCents: 1500 });
    assert.equal(m.variations.length, 0);
    const p = modelToListingParts(m, 1500);
    assert.deepEqual(p.rows, []);
    assert.deepEqual(p.priceMatrix, []);
    assert.equal(p.priceVaryOn, null);
    assert.equal(p.minPriceCents, 1500);
  });
});

describe("ilan form durumu", () => {
  const base = () =>
    listing(
      [row("Size", "S", { quantity: 3, sku: "SK-S" }), row("Size", "M"), row("Color", "Black")],
      [
        { keys: ["S", "Black"], priceCents: 2000 },
        { keys: ["M", "Black"], priceCents: 2000 },
      ],
      "none",
    );

  it("dokunulmadiysa yuklenen satirlar aynen, matris gonderilmez", () => {
    const l = base();
    const s = initialVarState(l);
    const save = varStateForSave(s, 2000);
    assert.equal(save.pricing, null);
    assert.deepEqual(
      save.rows.map((r) => [r.propertyName, r.value, r.quantity, r.sku]),
      [["Size", "S", 3, "SK-S"], ["Size", "M", null, null], ["Color", "Black", null, null]],
    );
    assert.equal(varStateProblem(s), null);
  });

  it("deger basina adet/SKU korunur ve dokunulunca matris uretilir", () => {
    const s0 = initialVarState(base());
    const keyS = s0.form.vars[0].rows[0].key;
    assert.deepEqual(s0.extras[keyS], { quantity: "3", sku: "SK-S" });
    const s1 = setExtra(s0, keyS, { quantity: "7" });
    assert.equal(s1.touched, true);
    const save = varStateForSave(s1, 2000);
    assert.equal(save.rows[0].quantity, 7);
    assert.equal(save.rows[0].sku, "SK-S");
    assert.equal(save.pricing?.priceMatrix.length, 2);
    assert.equal(save.pricing?.priceVaryOn, "none");
  });

  it("gecersiz adet hatasi", () => {
    const s0 = initialVarState(base());
    const s1 = setExtra(s0, s0.form.vars[0].rows[1].key, { quantity: "0" });
    assert.equal(Object.keys(extrasErrors(s1)).length, 1);
    assert.ok(varStateProblem(s1));
  });

  it("ucuncu varyasyon eklenir, 400/2500 siniri ve kayit", () => {
    let s = initialVarState(base());
    s = updateVarForm(s, (f) => addVariation(f));
    assert.equal(s.form.vars.length, 3);
    assert.match(varStateProblem(s) ?? "", /Add a value to variation/);
    s = updateVarForm(s, (f) => updateVariation(f, 2, (v) => addValuesTo(v, ["Tee", "Hoodie"]).v));
    assert.equal(varStateProblem(s), null);
    s = updateVarForm(s, (f) => ({ ...f, mode: "variation:2" }));
    const save = varStateForSave(s, 2000);
    assert.equal(save.pricing?.priceMatrix.length, 4);
    assert.equal(save.pricing?.priceVaryOn, "variation:2");
    assert.equal(comboStats(s.form).cap, 2500);
  });

  it("bos ilan durumu", () => {
    const s = emptyVarState();
    const save = varStateForSave(s, null);
    assert.deepEqual(save.rows, []);
    assert.equal(save.pricing, null);
  });
});

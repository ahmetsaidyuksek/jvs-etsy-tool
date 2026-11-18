// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/components/profiles/pricing-state.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { profileInputSchema } from "@/lib/profiles/types";
import {
  buildCellsInput,
  buildColorsInput,
  buildSizeGroupsInput,
  cellId,
  cellsFromDTO,
  comboCounts,
  computeCellValues,
  effectivePricesCents,
  groupsFromDTO,
  hiddenOverrideCount,
  runsOfSizes,
  setCellsOff,
  sizesInScope,
  type CellMap,
  type PricingState,
} from "./pricing-state";

const sizes = [
  { key: "s1", value: "Short Sleeve / S", price: "", cost: "" },
  { key: "s2", value: "Short Sleeve / M", price: "25", cost: "" },
  { key: "s3", value: "Sweatshirt / S", price: "", cost: "" },
  { key: "s4", value: "One Size", price: "", cost: "" },
];
const colors = [
  { key: "c1", value: "White", price: "", cost: "" },
  { key: "c2", value: "Black", price: "30", cost: "12" },
];

function state(over: Partial<PricingState> = {}): PricingState {
  return {
    mode: "none",
    basePrice: "20",
    baseCost: "8",
    buyerShipping: "",
    sizes,
    colors,
    groups: { "Short Sleeve": { price: "22", cost: "9" } },
    cells: {},
    ...over,
  };
}

test("mod hiyerarsisi: beden modunda beden > grup > baz", () => {
  const calc = computeCellValues(state({ mode: "size" }));
  assert.equal(calc[cellId("s1", "c1")].priceCents, 2200); // grup
  assert.equal(calc[cellId("s2", "c1")].priceCents, 2500); // beden
  assert.equal(calc[cellId("s3", "c1")].priceCents, 2000); // baz
  assert.equal(calc[cellId("s1", "c2")].priceCents, 2200); // renk yok sayilir
  assert.equal(calc[cellId("s1", "c1")].costCents, 900);
});

test("renk modunda renk > baz; none modunda baz", () => {
  const color = computeCellValues(state({ mode: "color" }));
  assert.equal(color[cellId("s1", "c2")].priceCents, 3000);
  assert.equal(color[cellId("s1", "c1")].priceCents, 2000);
  const none = computeCellValues(state({ mode: "none" }));
  assert.equal(none[cellId("s2", "c2")].priceCents, 2000);
});

test("both modunda hucre > beden > grup > renk > baz; placeholder hucresiz deger", () => {
  const cells: CellMap = { [cellId("s1", "c1")]: { price: "40", cost: "" } };
  const calc = computeCellValues(state({ mode: "both", cells }));
  assert.equal(calc[cellId("s1", "c1")].priceCents, 4000);
  assert.equal(calc[cellId("s1", "c1")].defPrice, 2200);
  assert.equal(calc[cellId("s3", "c2")].priceCents, 3000); // renk
  assert.equal(calc[cellId("s3", "c1")].priceCents, 2000); // baz
});

test("buildCellsInput: devre disi ve fiyatli hucreler gider, etkinlerde enabled yok", () => {
  const cells: CellMap = {
    [cellId("s1", "c1")]: { price: "", cost: "", off: true },
    [cellId("s2", "c2")]: { price: "31,5", cost: "" },
    [cellId("s3", "c1")]: { price: "", cost: "" },
  };
  const out = buildCellsInput(sizes, colors, cells);
  assert.deepEqual(out, [
    { size: "Short Sleeve / S", color: "White", price: null, cost: null, enabled: false },
    { size: "Short Sleeve / M", color: "Black", price: 31.5, cost: null },
  ]);
});

test("buildSizeGroupsInput: yalniz mevcut gruplar ve dolu satirlar, dolar", () => {
  const out = buildSizeGroupsInput(sizes, {
    "Short Sleeve": { price: "22", cost: "" },
    Sweatshirt: { price: "", cost: "" },
    Silinmis: { price: "5", cost: "" },
  });
  assert.deepEqual(out, [{ group: "Short Sleeve", price: 22, cost: null }]);
});

test("DTO'dan yukleme ve ProfileInput'a geri gonderme (round-trip) zod'dan gecer", () => {
  const rows = [{ key: "a", value: "Short Sleeve / S" }, { key: "b", value: "Short Sleeve / M" }];
  const cols = [{ key: "x", value: "White" }, { key: "y", value: "Black" }];
  const cells = cellsFromDTO(
    [
      { size: "Short Sleeve / S", color: "White", priceCents: null, costCents: null, enabled: false },
      { size: "Short Sleeve / M", color: "Black", priceCents: 2500, costCents: 900 },
      { size: "Yok", color: "White", priceCents: 1, costCents: null },
    ],
    rows,
    cols,
  );
  assert.deepEqual(cells[cellId("a", "x")], { price: "", cost: "", off: true });
  assert.deepEqual(cells[cellId("b", "y")], { price: "25.00", cost: "9.00" });
  assert.equal(Object.keys(cells).length, 2);
  const groups = groupsFromDTO([{ group: "Short Sleeve", priceCents: 2200, costCents: null }]);
  assert.deepEqual(groups, { "Short Sleeve": { price: "22.00", cost: "" } });

  const sz = rows.map((r) => ({ ...r, price: "", cost: "" }));
  const cl = cols.map((c) => ({ ...c, shade: "light" as const, price: c.key === "y" ? "30" : "", cost: "" }));
  const parsed = profileInputSchema.safeParse({
    name: "P",
    description: "d",
    price: 20,
    sizes: sz.map((s) => ({ value: s.value })),
    colors: buildColorsInput(cl),
    cells: buildCellsInput(sz, cl, cells),
    priceVaryOn: "both",
    sizeGroups: buildSizeGroupsInput(sz, groups),
  });
  assert.ok(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues));
  assert.equal(parsed.data.colors[1].price, 30);
  assert.equal(parsed.data.cells.find((c) => c.enabled === false)?.size, "Short Sleeve / S");
});

test("hepsi kapali ise zod 'en az bir kombinasyon' hatasi verir", () => {
  const sz = [{ key: "a", value: "S", price: "", cost: "" }];
  const cl = [{ key: "x", value: "White", shade: "light" as const, price: "", cost: "" }];
  const cells: CellMap = setCellsOff({}, [cellId("a", "x")], true);
  const parsed = profileInputSchema.safeParse({
    name: "P",
    description: "d",
    price: 20,
    sizes: [{ value: "S" }],
    colors: buildColorsInput(cl),
    cells: buildCellsInput(sz, cl, cells),
  });
  assert.equal(parsed.success, false);
  assert.ok(!parsed.success && parsed.error.issues.some((i) => i.message === "En az bir beden/renk kombinasyonu etkin olmalı"));
});

test("setCellsOff: kapat/ac, bos kayitlar silinir, fiyat korunur", () => {
  let cells: CellMap = { a: { price: "10", cost: "" } };
  cells = setCellsOff(cells, ["a", "b"], true);
  assert.equal(cells.a.off, true);
  assert.equal(cells.a.price, "10");
  assert.equal(cells.b.off, true);
  cells = setCellsOff(cells, ["a", "b"], false);
  assert.deepEqual(cells, { a: { price: "10", cost: "" } });
});

test("comboCounts: N etkin / M kombinasyon", () => {
  const cells = setCellsOff({}, [cellId("s1", "c1"), cellId("s2", "c1")], true);
  assert.deepEqual(comboCounts({ sizes, colors, cells }), { enabled: 6, total: 8 });
  const all = setCellsOff({}, sizes.flatMap((s) => colors.map((c) => cellId(s.key, c.key))), true);
  assert.equal(comboCounts({ sizes, colors, cells: all }).enabled, 0);
});

test("effectivePricesCents devre disi hucreleri saymaz", () => {
  const cells = setCellsOff({}, [cellId("s1", "c1")], true);
  assert.equal(effectivePricesCents(state({ mode: "size", cells })).length, 7);
});

test("hiddenOverrideCount: kipin kullanmadigi girdiler", () => {
  const cells: CellMap = { [cellId("s1", "c1")]: { price: "40", cost: "" } };
  // none: beden(1)+renk(1)+grup(1)+hucre(1)
  assert.equal(hiddenOverrideCount(state({ mode: "none", cells })), 4);
  assert.equal(hiddenOverrideCount(state({ mode: "size", cells })), 2); // renk + hucre
  assert.equal(hiddenOverrideCount(state({ mode: "color", cells })), 3); // beden + grup + hucre
  assert.equal(hiddenOverrideCount(state({ mode: "both", cells })), 0);
});

test("sizesInScope: tumu, grup, tek beden; runsOfSizes", () => {
  assert.equal(sizesInScope(sizes, "__all__").length, 4);
  assert.deepEqual(sizesInScope(sizes, "g:Short Sleeve").map((s) => s.key), ["s1", "s2"]);
  assert.deepEqual(sizesInScope(sizes, "s3").map((s) => s.key), ["s3"]);
  assert.deepEqual(runsOfSizes(sizes).map((r) => [r.group, r.sizes.length]), [["Short Sleeve", 2], ["Sweatshirt", 1], [null, 1]]);
});

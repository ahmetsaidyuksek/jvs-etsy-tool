import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_MODEL_FILTERS, filterModels, type ModelIndexRow } from "./model-index";

const base = { kind: "", ageGroup: "adult", taxonomyId: null, colorCount: 0, createdAt: "2026-01-01", updatedAt: "2026-01-01" };
const rows: ModelIndexRow[] = [
  { ...base, id: "a", subcategoryId: "adult", subcategory: "Adult", name: "Heavy Tee", code: "1717", kind: "Tee", categoryId: "cl", category: "Clothing", brandId: "cc", brand: "Comfort Colors", taxonomyId: 10, colorCount: 4 },
  { ...base, id: "b", name: "Kids Tee", code: "10", kind: "Tee", categoryId: "cl", category: "Clothing", brandId: "g", brand: "Gildan", ageGroup: "youth", updatedAt: "2026-02-01" },
  { ...base, id: "c", name: "Amber Candle", code: "", categoryId: "home", category: "Home", brandId: "other", brand: "Studio", createdAt: "2026-03-01", colorCount: 2 },
  { ...base, id: "d", name: "İpek Kolye", code: "2", categoryId: "j", category: "Jewelry", brandId: "s", brand: "Studio", taxonomyId: 11 },
];
const ids = (f: Partial<typeof EMPTY_MODEL_FILTERS>) => filterModels(rows, { ...EMPTY_MODEL_FILTERS, ...f }).map((m) => m.id);
test("all models include every product type and filters combine", () => {
  assert.equal(ids({}).length, 4);
  assert.deepEqual(ids({ categoryId: "cl", subcategoryId: "adult" }), ["a"]);
  assert.deepEqual(ids({ categoryId: "cl", subcategoryId: "unassigned" }), ["b"]);
  assert.deepEqual(ids({ categoryId: "cl", brandId: "g", ageGroup: "youth", kind: "Tee", taxonomy: "unmapped" }), ["b"]);
  assert.deepEqual(ids({ categoryId: "cl", brandId: "other" }), []);
  assert.deepEqual(ids({ taxonomy: "mapped" }), ["a", "d"]);
});
test("search matches multiple fields, codes, and Turkish accents", () => {
  assert.deepEqual(ids({ query: "comfort 1717" }), ["a"]);
  assert.deepEqual(ids({ query: "ipek KOLYE" }), ["d"]);
  assert.deepEqual(ids({ query: "Etsy missing" }), []);
});
test("numeric code sort puts missing codes last; time and count sorts are stable", () => {
  assert.deepEqual(ids({ sort: "code" }), ["d", "b", "a", "c"]);
  assert.equal(ids({ sort: "newest" })[0], "c");
  assert.equal(ids({ sort: "updated" })[0], "b");
  assert.deepEqual(ids({ sort: "colors" }).slice(0, 2), ["a", "c"]);
  assert.deepEqual(rows.map((m) => m.id), ["a", "b", "c", "d"]);
});

test("branch and shared brand filters include descendants and same-name brand records", () => {
  assert.deepEqual(ids({categoryId:"cl",subcategoryId:"node:1",subcategoryIds:["adult"]}),["a"]);
  assert.deepEqual(ids({brandId:"studio",brandIds:["other","s"]}),["c","d"]);
  assert.deepEqual(ids({brandId:"studio",brandIds:[]}),[]);
});
import assert from "node:assert/strict";
import { test } from "node:test";
import { req } from "../etsy/requests";
import { collectPropertyValues, describeVariationImages, firstImagePerColor, planVariationImages, toVariationImageItems } from "./variation-images";

const product = (size: string, color: string, ids: { size?: number; color?: number } = {}, deleted = false) => ({
  is_deleted: deleted,
  property_values: [
    { property_id: 513, property_name: "Size", values: [size], value_ids: ids.size ? [ids.size] : [] },
    { property_id: 514, property_name: "Color", values: [color], value_ids: ids.color ? [ids.color] : [] },
  ],
});

const inv = [
  product("S", "Black", { size: 11, color: 21 }),
  product("M", "Black", { size: 12, color: 21 }),
  product("S", "White", { size: 11, color: 22 }),
  product("M", "White", { size: 12, color: 22 }),
  product("S", "Navy", { size: 11, color: 23 }),
];

test("collectPropertyValues: tekrarsiz, silinenler atlanir, value_id okunur", () => {
  const pv = collectPropertyValues([...inv, product("L", "Red", { size: 13, color: 24 }, true)]);
  assert.equal(pv.length, 2 + 3);
  assert.deepEqual(pv.filter((v) => v.propertyId === 514).map((v) => [v.value, v.valueId]), [["Black", 21], ["White", 22], ["Navy", 23]]);
});

test("firstImagePerColor: renk basina ilk (en kucuk sira) gorsel; renksiz/kimliksiz atlanir", () => {
  const m = firstImagePerColor([
    { colorValue: "White", imageRef: "w2", rank: 5 },
    { colorValue: "black", imageRef: "b1", rank: 2 },
    { colorValue: "Black", imageRef: "b3", rank: 7 },
    { colorValue: "White", imageRef: "w1", rank: 3 },
    { colorValue: null, imageRef: "x", rank: 1 },
    { colorValue: "Red", imageRef: null, rank: 4 },
  ]);
  assert.deepEqual([...m.values()].map((v) => v.imageRef), ["b1", "w1"]);
});

test("planVariationImages: renk -> gorsel; gorseli olmayan renk (Navy) sessizce atlanir; renk ozelligi degerlerden bulunur", () => {
  const plan = planVariationImages(
    [
      { colorValue: "White", imageRef: "902", rank: 4 },
      { colorValue: "Black", imageRef: "901", rank: 1 },
      { colorValue: "Black", imageRef: "903", rank: 6 },
      { colorValue: null, imageRef: "904", rank: 9 },
    ],
    collectPropertyValues(inv),
  );
  assert.equal(plan.propertyId, 514);
  assert.deepEqual(plan.unmatched, []);
  assert.deepEqual(plan.entries.map((e) => [e.value, e.valueId, e.imageRef]), [["Black", 21, "901"], ["White", 22, "902"]]);
  assert.deepEqual(describeVariationImages(plan), ["Black → görsel 1", "White → görsel 4"]);
  const { items, skipped } = toVariationImageItems(plan);
  assert.deepEqual(items, [
    { property_id: 514, value_id: 21, image_id: 901 },
    { property_id: 514, value_id: 22, image_id: 902 },
  ]);
  assert.deepEqual(skipped, []);
});

test("planVariationImages: envanterde olmayan renk 'unmatched'; hic renkli gorsel yoksa bos plan", () => {
  const p = planVariationImages([{ colorValue: "Green", imageRef: "1", rank: 1 }, { colorValue: "Black", imageRef: "2", rank: 2 }], collectPropertyValues(inv));
  assert.deepEqual(p.unmatched, ["Green"]);
  assert.equal(p.entries.length, 1);
  const none = planVariationImages([{ colorValue: null, imageRef: "1", rank: 1 }], collectPropertyValues(inv));
  assert.deepEqual(none, { propertyId: null, propertyName: null, entries: [], unmatched: [] });
  const noProp = planVariationImages([{ colorValue: "Green", imageRef: "1", rank: 1 }], []);
  assert.equal(noProp.propertyId, null);
  assert.deepEqual(noProp.unmatched, ["Green"]);
});

test("planVariationImages: beden degeriyle ayni adli renk varsa renk adli ozellik secilir", () => {
  const pv = collectPropertyValues([
    { property_values: [{ property_id: 513, property_name: "Size", values: ["Black"], value_ids: [5] }] },
    { property_values: [{ property_id: 514, property_name: "Color", values: ["Black"], value_ids: [6] }] },
  ]);
  const p = planVariationImages([{ colorValue: "Black", imageRef: "9", rank: 1 }], pv);
  assert.equal(p.propertyId, 514);
});

test("toVariationImageItems: value_id ya da gorsel kimligi sayisal degilse atlanir (deneme yer tutucusu), tekrar yok", () => {
  const plan = planVariationImages(
    [{ colorValue: "Black", imageRef: "{new_image_1}", rank: 1 }, { colorValue: "White", imageRef: "50", rank: 2 }],
    collectPropertyValues([product("S", "Black", { color: 21 }), product("S", "White", {})]),
  );
  const { items, skipped } = toVariationImageItems(plan);
  assert.deepEqual(items, []);
  assert.deepEqual(skipped, ["Black", "White"]);
});

test("istek tanimi: POST /shops/{shop}/listings/{id}/variation-images, JSON govde (OpenAPI updateVariationImages)", () => {
  const spec = req.updateVariationImages(9, 123, { variation_images: [{ property_id: 514, value_id: 21, image_id: 901 }] });
  assert.equal(spec.op, "updateVariationImages");
  assert.equal(spec.method, "POST");
  assert.equal(spec.path, "/shops/9/listings/123/variation-images");
  assert.deepEqual(spec.body, { kind: "json", json: { variation_images: [{ property_id: 514, value_id: 21, image_id: 901 }] } });
});

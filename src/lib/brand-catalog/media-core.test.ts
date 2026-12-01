// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/brand-catalog/media-core.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { availabilityText, catalogTemplateValues, modelsText } from "./catalog";
import { mediaFileName, slugify } from "./media-core";
import type { CatalogStyle } from "./types";
import { resolveTemplate } from "@/lib/templates/listing-template";

test("dosya adi kullanicinin verdigi addan; Turkce harfler, tekrarlar -2", () => {
  assert.equal(slugify("Çocuk Beden Tablosu — Ölçüler"), "cocuk-beden-tablosu-olculer");
  assert.equal(mediaFileName("Comfort Colors 1717", "Size Chart", "image/png", []), "comfort-colors-1717-size-chart.png");
  assert.equal(mediaFileName("Comfort Colors 1717", "Size Chart", "image/jpeg", ["comfort-colors-1717-size-chart.jpg"]), "comfort-colors-1717-size-chart-2.jpg");
  assert.equal(mediaFileName("Gildan 5000", "  ", "image/webp", []), "gildan-5000-photo.webp");
});

const S: CatalogStyle = {
  key: "m1",
  categoryId: "c",
  category: "Giyim",
  brandId: "b",
  brand: "Comfort Colors",
  style: "1717",
  name: "Heavyweight Tee",
  kind: "T-Shirt",
  ageGroup: "adult",
  audience: ["Unisex"],
  printPlaces: [],
  mockupViews: [],
  garmentType: "T-Shirt",
  fabric: "6.1 oz, 100% cotton",
  fit: "Relaxed Fit",
  features: "",
  care: "",
  notes: "",
  sizes: ["S", "M", "3XL", "4XL"],
  sizeChart: {},
  unavailable: ["3XL|p", "4XL|p", "S|w"],
  colorIds: ["p", "w"],
  colorNames: { p: "Pepper", w: "White" },
};

test("{models} ve {availability}: renk basina olmayan bedenler; yalnizca sunulan bedenler", () => {
  assert.equal(modelsText(S), "Comfort Colors 1717 Heavyweight Tee — 6.1 oz, 100% cotton · Relaxed Fit");
  assert.equal(availabilityText(S), "Pepper: not available in 3XL, 4XL\nWhite: not available in S");
  assert.equal(availabilityText(S, ["M", "3XL"]), "Pepper: not available in 3XL");
  const r = resolveTemplate("{models}\n{availability}", { title: "", sku: "", section: "", designs: null, colors: [], sizes: [], priceCents: null, minPriceCents: null, catalog: catalogTemplateValues(S) });
  assert.deepEqual(r.unknown, []);
  assert.ok(r.text.startsWith("Comfort Colors 1717 Heavyweight Tee"));
  assert.ok(r.text.includes("Pepper: not available in 3XL, 4XL"));
});

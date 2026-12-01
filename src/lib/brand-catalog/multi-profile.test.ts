import assert from "node:assert/strict";
import { test } from "node:test";
import { buildModelsVariations, shortSize, sizeRank, sizesUpTo, type BuildModel } from "./multi-profile";
import type { CatalogStyle } from "./types";

const style = (key: string, sizes: string[], unavailable: string[] = []): CatalogStyle =>
  ({ key, categoryId: "c", category: "Giyim", brandId: "b", brand: "B", style: key, name: key, kind: "T-shirt", ageGroup: "adult", audience: ["Unisex"], printPlaces: [], mockupViews: [], garmentType: "T-shirt", fabric: "", fit: "", features: "", care: "", notes: "", sizes, sizeChart: {}, unavailable }) as CatalogStyle;
const col = (n: string) => ({ id: n.toLowerCase(), name: n, shade: "light" as const });

test("sizeRank / sizesUpTo: uzun ve kisa adlar; cocuk bedenleri sinirdan etkilenmez", () => {
  assert.equal(sizeRank("2X Large"), 5);
  assert.equal(sizeRank("xl"), 4);
  assert.equal(sizeRank("Youth Large"), null);
  assert.deepEqual(sizesUpTo(["Small", "X Large", "2X Large", "3X Large", "Youth X Large"], "2X Large"), ["Small", "X Large", "2X Large", "Youth X Large"]);
  assert.deepEqual(sizesUpTo(["S", "4XL"], null), ["S", "4XL"]);
});

test("400 siniri: en cok modelde olan renkler secilir, sigmayanlar raporlanir; en buyuk beden uygulanir", () => {
  const sizes = ["Small", "Medium", "Large", "X Large", "2X Large", "3X Large"];
  const many = Array.from({ length: 30 }, (_, i) => col(`C${String(i).padStart(2, "0")}`));
  const models: BuildModel[] = [
    { style: style("tee", sizes), label: "Tee", colors: many },
    { style: style("long", sizes), label: "Long", colors: many.slice(0, 10) },
    { style: style("sweat", sizes), label: "Sweat", colors: many.slice(0, 5) },
  ];
  const { report } = buildModelsVariations(models, 0, { maxSize: "2X Large", layout: "split" });
  assert.equal(report.maxSize, "2X Large");
  assert.deepEqual(report.sizes, sizes.slice(0, 5));
  // 3 stil x 5 beden = 15 -> en fazla 26 renk
  assert.equal(report.colorLimit, 26);
  assert.ok(report.products <= 400, String(report.products));
  // ortak renkler (3 modelde olan C00-C04, 2 modelde olan C05-C09) mutlaka secilir
  for (const n of ["C00", "C04", "C09"]) assert.ok(report.colors.includes(n), n);
  assert.equal(report.droppedColors.length, 4);
  assert.ok(report.warnings.includes("colorsDropped"));
  assert.deepEqual(report.errors, []);
});

test("kapali kombinasyon modelden gelir (sinirli bedenlerde)", () => {
  const m: BuildModel = { style: style("t", ["Small", "X Large", "3X Large"], ["X Large|red"]), label: "", colors: [col("Red"), col("Blue")] };
  const { input, report } = buildModelsVariations([m], 0, { maxSize: "X Large" });
  assert.deepEqual(report.sizes, ["Small", "X Large"]);
  assert.deepEqual(input.combos.filter((c) => c.enabled === false).map((c) => c.keys.join("/")), ["X Large/Red"]);
});

test("defaultStyleLabel: cocuk modeline Youth oneki", async () => {
  const { defaultStyleLabel } = await import("./multi-profile");
  assert.equal(defaultStyleLabel({ ...style("y", []), ageGroup: "youth", audience: ["Unisex", "Girls", "Boys"] }), "Youth Tee");
  assert.equal(defaultStyleLabel(style("a", [])), "T-shirt");
  assert.equal(defaultStyleLabel({ ...style("b", []), ageGroup: "baby" }), "Baby Tee");
});

test("birlesik duzen: Size = 'Etiket / KISA', yalnizca modelin bedenleri; renk payi beden toplamina gore", () => {
  const adult = ["Small", "Medium", "Large", "X Large", "2X Large", "3X Large"];
  const youth = ["Youth X Small", "Youth Small", "Youth Medium", "Youth Large", "Youth X Large"];
  const many = Array.from({ length: 20 }, (_, i) => col(`C${String(i).padStart(2, "0")}`));
  const models: BuildModel[] = [
    { style: style("tee", adult), label: "T-shirt", colors: many },
    { style: style("ls", adult, ["Small|c00"]), label: "Long Sleeve", colors: many },
    { style: style("sw", adult), label: "Sweatshirt", colors: many },
    { style: { ...style("y", youth), ageGroup: "youth", audience: ["Unisex", "Girls", "Boys"] }, label: "Youth Tee", colors: many },
  ];
  const { input, report } = buildModelsVariations(models, 0, { maxSize: "2X Large" });
  assert.equal(report.layout, "combined");
  assert.equal(input.variations.length, 2);
  assert.equal(report.sizes.length, 20); // 5+5+5+5
  assert.equal(report.colorLimit, 20); // 400 / 20
  assert.ok(report.sizes.includes("T-shirt / 2XL") && report.sizes.includes("Youth Tee / XS") && report.sizes.includes("Long Sleeve / S"));
  assert.ok(report.products <= 400);
  assert.deepEqual(input.combos.filter((c) => c.enabled === false).map((c) => c.keys.join("|")), ["Long Sleeve / S|C00"]);
  assert.deepEqual(report.errors, []);
});

test("birlesik duzen: 20 karakteri asan deger hata verir; shortSize", () => {
  assert.equal(shortSize("2X Large", "T-shirt"), "2XL");
  assert.equal(shortSize("Youth Medium", "Youth Tee"), "M");
  assert.equal(shortSize("Youth Medium", "Kids"), "M");
  assert.equal(shortSize("Youth Medium", "T-shirt"), "YM");
  const models: BuildModel[] = [
    { style: style("a", ["2X Large"]), label: "Heavyweight Sweatshirt", colors: [col("Red")] },
    { style: style("b", ["Small"]), label: "Tee", colors: [col("Red")] },
  ];
  assert.ok(buildModelsVariations(models, 0).report.errors.includes("valueTooLong"));
});

test("modelOfferedSizes: birlesik degerlerden modelin bedenleri", async () => {
  const { modelOfferedSizes } = await import("./sizes");
  const offered = ["T-shirt / S", "T-shirt / 2XL", "Youth Tee / XS", "Youth Tee / M"];
  assert.deepEqual(modelOfferedSizes(["Small", "Medium", "2X Large", "3X Large"], "T-shirt", offered), ["Small", "2X Large"]);
  assert.deepEqual(modelOfferedSizes(["Youth X Small", "Youth Small", "Youth Medium"], "Youth Tee", offered), ["Youth X Small", "Youth Medium"]);
  assert.deepEqual(modelOfferedSizes(["Small", "Medium"], "x", ["Small"]), ["Small"]);
  assert.equal(modelOfferedSizes(["Small"], "x", []), null);
});

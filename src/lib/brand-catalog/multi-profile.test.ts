import assert from "node:assert/strict";
import { test } from "node:test";
import { buildModelsVariations, sizeRank, sizesUpTo, type BuildModel } from "./multi-profile";
import type { CatalogStyle } from "./types";

const style = (key: string, sizes: string[], unavailable: string[] = []): CatalogStyle =>
  ({ key, categoryId: "c", category: "Giyim", brandId: "b", brand: "B", style: key, name: key, kind: "T-shirt", audience: "Unisex", printPlaces: [], mockupViews: [], garmentType: "T-shirt", fabric: "", fit: "", features: "", care: "", notes: "", sizes, sizeChart: {}, unavailable }) as CatalogStyle;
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
  const { report } = buildModelsVariations(models, 0, { maxSize: "2X Large" });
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
  assert.equal(defaultStyleLabel({ ...style("y", []), audience: "Youth" }), "Youth T-shirt");
  assert.equal(defaultStyleLabel(style("a", [])), "T-shirt");
});

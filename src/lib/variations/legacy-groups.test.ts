// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/variations/legacy-groups.test.ts
// Grup özelliği kaldırıldı; eski grup fiyatları değer fiyatlarına indirilir. Bu testler, ETKİN fiyat/maliyet/etkin değerlerinin
// eski çözümle (test-support/production-profile.ts oldEffectiveCell) birebir aynı kaldığını kanıtlar.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compatibleColors } from "@/lib/profiles/colors";
import { COLORS, PRODUCTION_GROUP_PRICES, SIZES, oldEffectiveCell, productionLegacy, productionRow } from "@/test-support/production-profile";
import { listCells, resolveCell } from "./combos";
import { filterByInkTone } from "./ink";
import { legacyToModel, modelToLegacyColumns, rowToLegacyView, rowToModel } from "./legacy";
import { parseLegacyGroupPrices, pushDownGroupPrices } from "./legacy-groups";
import { parseVariationModel, serializeVariationModel } from "./model";
import type { PriceMode } from "./types";

const baseOf = { priceCents: 2499, costCents: 900 };
const MODES = ["both", "size", "color", "none", null] as const;
/** eski kip -> yeni kip (legacy.ts legacyToModel ile aynı eşleme; beden = 0., renk = 1. varyasyon) */
const NEW_MODE: Record<string, PriceMode | null> = { both: "all", size: "variation:0", color: "variation:1", none: "none" };

test("üretim profili (eski satır, grup fiyatları sizeGroupPrices sütununda): 400 hücrede fiyat/maliyet/etkin AYNI", () => {
  for (const mode of MODES) {
    const row = productionRow(mode);
    const legacy = productionLegacy(mode);
    const model = rowToModel(row);
    assert.equal(model.priceMode, mode === null ? null : NEW_MODE[mode]);
    const resolve = (keys: string[]) => resolveCell(model, baseOf, keys);
    let n = 0;
    for (const s of SIZES)
      for (const c of COLORS) {
        const old = oldEffectiveCell(legacy, PRODUCTION_GROUP_PRICES, baseOf, s, c);
        const now = resolve([s, c]);
        assert.deepEqual([now.priceCents, now.costCents, now.enabled], [old.priceCents, old.costCents, old.enabled], `kip=${mode} ${s} | ${c}`);
        n++;
      }
    assert.equal(n, 400);
    // grup bilgisi modelde YOK; fiyat değerlerde
    assert.equal(JSON.stringify(model).includes("group"), false);
  }
});

test("üretim profili: eski görünüm (beden/renk) da aynı etkin fiyatları verir; sizeGroupPrices sütunu '[]' yazılır", () => {
  for (const mode of MODES) {
    const legacy = productionLegacy(mode);
    const view = rowToLegacyView(productionRow(mode));
    assert.equal("sizeGroupPrices" in view, false);
    const cols = modelToLegacyColumns(rowToModel(productionRow(mode)));
    assert.equal(cols.sizeGroupPrices, "[]");
    // eski görünümdeki bedenlerin fiyatı, kip grupları kullanıyorsa gruplar dahil eski etkin değerdir
    const m = legacyToModel(view);
    for (const s of SIZES)
      for (const c of COLORS) {
        const old = oldEffectiveCell(legacy, PRODUCTION_GROUP_PRICES, baseOf, s, c);
        const now = resolveCell(m, baseOf, [s, c]);
        assert.deepEqual([now.priceCents, now.costCents, now.enabled], [old.priceCents, old.costCents, old.enabled], `kip=${mode} ${s} | ${c}`);
      }
  }
});

test("üretim profili: her mürekkep tonunda (any/light/dark) etkin değerler eski çözümle aynı", () => {
  for (const mode of MODES) {
    const legacy = productionLegacy(mode);
    const model = rowToModel(productionRow(mode));
    for (const tone of ["any", "light", "dark"]) {
      const compatible = compatibleColors(legacy.colors, tone);
      const { model: filtered, colorCount } = filterByInkTone(model, tone);
      assert.equal(colorCount, compatible.length);
      const cells = listCells(filtered, baseOf);
      assert.equal(cells.length, SIZES.length * compatible.length);
      let i = 0;
      for (const s of SIZES)
        for (const c of compatible) {
          const old = oldEffectiveCell(legacy, PRODUCTION_GROUP_PRICES, baseOf, s, c.value, compatible);
          const now = cells[i++];
          assert.deepEqual(now.keys, [s, c.value]);
          assert.deepEqual([now.priceCents, now.costCents, now.enabled], [old.priceCents, old.costCents, old.enabled], `kip=${mode} ton=${tone} ${s} | ${c.value}`);
        }
    }
  }
});

test("eski variationsJson (groupPrices var): okununca değerlere indirilir; kip kullanmıyorsa yalnız atılır", () => {
  for (const mode of MODES) {
    const legacy = productionLegacy(mode);
    const plain = legacyToModel(legacy); // gruplar henüz yok
    const raw = JSON.parse(serializeVariationModel(plain));
    raw.variations[0].groupPrices = PRODUCTION_GROUP_PRICES; // eski biçim: 1. varyasyonun grup fiyatları
    const model = parseVariationModel(JSON.stringify(raw))!;
    assert.equal(JSON.stringify(model).includes("group"), false);
    for (const s of SIZES)
      for (const c of COLORS) {
        const old = oldEffectiveCell(legacy, PRODUCTION_GROUP_PRICES, baseOf, s, c);
        const now = resolveCell(model, baseOf, [s, c]);
        assert.deepEqual([now.priceCents, now.costCents, now.enabled], [old.priceCents, old.costCents, old.enabled], `kip=${mode} ${s} | ${c}`);
      }
  }
  // yeniden kaydetmek grup yazmaz ve fiyatları korur
  const m = rowToModel(productionRow("both"));
  assert.deepEqual(parseVariationModel(serializeVariationModel(m)), m);
});

test("push-down kuralları: kendi fiyatı/maliyeti olan değer ezilmez; fiyat ve maliyet bağımsız; ' / ' yoksa grup yok", () => {
  const values = [
    { value: "SS / S" },
    { value: "SS / M", priceCents: 3000 },
    { value: "SS / L", costCents: 500 },
    { value: "XL" },
    { value: " / odd" },
  ];
  const groups = parseLegacyGroupPrices([{ group: "SS", priceCents: 2400, costCents: 1100 }]);
  assert.deepEqual(pushDownGroupPrices(values, groups), [
    { value: "SS / S", priceCents: 2400, costCents: 1100 },
    { value: "SS / M", priceCents: 3000, costCents: 1100 },
    { value: "SS / L", costCents: 500, priceCents: 2400 },
    { value: "XL" },
    { value: " / odd" },
  ]);
  assert.deepEqual(pushDownGroupPrices(values, []), values);
  // bozuk girdi atılır; fiyatı ve maliyeti boş olan / tekrar eden grup yok sayılır
  assert.deepEqual(parseLegacyGroupPrices("bozuk"), []);
  assert.deepEqual(
    parseLegacyGroupPrices([{ group: "A", priceCents: 2500 }, { group: "A", priceCents: 1 }, { group: "B" }, { group: "C", priceCents: 0, costCents: 700 }, { nope: 1 }]),
    [{ group: "A", priceCents: 2500, costCents: null }, { group: "C", priceCents: null, costCents: 700 }],
  );
});

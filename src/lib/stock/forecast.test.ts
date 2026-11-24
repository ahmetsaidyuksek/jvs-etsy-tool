// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/stock/forecast.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { computeForecast, forecastExportRows, parseForecastWeeks, parseForecastWindow, suggestOrder, type SoldLine } from "./forecast";
import type { StockRule } from "./resolve";

const NOW = new Date("2026-11-24T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const rules: StockRule[] = [
  { profileId: "p1", sizePrefix: "Short Sleeve", productId: "cc1717" },
  { profileId: "p1", sizePrefix: "Sweatshirt", productId: "g18000" },
];
const sold = (over: Partial<SoldLine>): SoldLine => ({ profileId: "p1", color: "Black", size: "Short Sleeve / M", quantity: 1, createdAt: daysAgo(5), ...over });

describe("suggestOrder", () => {
  test("hedef hafta talebi - (stok - acik siparis), yukari yuvarlanir, negatif olmaz", () => {
    assert.equal(suggestOrder(1, 4, 10, 0), 18); // 28 - 10
    assert.equal(suggestOrder(1, 4, 10, 3), 21); // 28 - (10 - 3)
    assert.equal(suggestOrder(0.3, 4, 0, 0), 9); // 8.4 -> 9
    assert.equal(suggestOrder(1, 2, 100, 0), 0);
    assert.equal(suggestOrder(0.1, 2, 0, 0), 2); // 1.4 -> 2
    assert.equal(suggestOrder(1 / 7, 4, 0, 0), 4); // tam 4: kayan nokta artigi 5'e yuvarlamasin
  });
});

describe("computeForecast", () => {
  test("hiz, stok gunu ve oneri: urun x renk x beden", () => {
    const res = computeForecast({
      soldLines: [sold({ quantity: 6 }), sold({ quantity: 3, createdAt: daysAgo(20) })],
      rules,
      stocks: [{ productId: "cc1717", color: "Black", size: "M", quantity: 9 }],
      openLines: [{ productId: "cc1717", color: "Black", size: "M", quantity: 2 }],
      now: NOW,
      windowDays: 30,
      targetWeeks: 4,
    });
    assert.equal(res.rows.length, 1);
    const r = res.rows[0];
    assert.equal(r.sold, 9);
    assert.equal(r.perDay, 0.3);
    assert.ok(Math.abs(r.perWeek - 2.1) < 1e-9);
    assert.equal(r.inStock, 9);
    assert.equal(r.openNeeded, 2);
    assert.equal(r.daysOfCover, 30); // 9 / 0.3
    assert.equal(r.suggested, 2);
  });

  test("pencere disi satislar sayilmaz; renk beden stok kaydi buyuk/kucuk harf duyarsiz", () => {
    const res = computeForecast({
      soldLines: [sold({ quantity: 4, color: "black", createdAt: daysAgo(10) }), sold({ quantity: 50, createdAt: daysAgo(45) })],
      rules,
      stocks: [{ productId: "cc1717", color: "Black", size: "M", quantity: 4 }],
      openLines: [],
      now: NOW,
      windowDays: 30,
      targetWeeks: 2,
    });
    assert.equal(res.rows.length, 1);
    assert.equal(res.rows[0].sold, 4);
    assert.equal(res.rows[0].color, "Black"); // stok kaydindaki yazim
    const wider = computeForecast({ soldLines: [sold({ quantity: 50, createdAt: daysAgo(45) })], rules, stocks: [], openLines: [], now: NOW, windowDays: 60, targetWeeks: 4 });
    assert.equal(wider.rows[0].sold, 50);
  });

  test("aciliyet sirasi: en az kalan gun once; stoksuz satir 0 gun", () => {
    const res = computeForecast({
      soldLines: [
        sold({ quantity: 30, color: "Black" }), // 1/gun, stok 60 -> 60 gun
        sold({ quantity: 30, color: "Navy" }), // stok 3 -> 3 gun
        sold({ quantity: 30, color: "White" }), // stok kaydi yok -> 0 gun
        sold({ quantity: 30, size: "Sweatshirt / L", color: "Black" }), // baska urun, stok 30 -> 30 gun
      ],
      rules,
      stocks: [
        { productId: "cc1717", color: "Black", size: "M", quantity: 60 },
        { productId: "cc1717", color: "Navy", size: "M", quantity: 3 },
        { productId: "g18000", color: "Black", size: "L", quantity: 30 },
      ],
      openLines: [],
      now: NOW,
      windowDays: 30,
      targetWeeks: 4,
    });
    assert.deepEqual(
      res.rows.map((r) => `${r.productId}/${r.color}/${r.size}`),
      ["cc1717/White/M", "cc1717/Navy/M", "g18000/Black/L", "cc1717/Black/M"],
    );
    assert.deepEqual(res.rows.map((r) => r.daysOfCover), [0, 3, 30, 60]);
    assert.equal(res.rows[3].suggested, 0); // 28 - 60 < 0
  });

  test("hic satmayan renkler gosterilmez; eslesemeyen kalemler sayilir", () => {
    const res = computeForecast({
      soldLines: [sold({}), sold({ profileId: null }), sold({ size: null }), sold({ size: "Hoodie / M" })],
      rules,
      stocks: [
        { productId: "cc1717", color: "Black", size: "M", quantity: 5 },
        { productId: "cc1717", color: "Pink", size: "M", quantity: 50 },
      ],
      openLines: [],
      now: NOW,
      windowDays: 30,
      targetWeeks: 4,
    });
    assert.equal(res.rows.length, 1);
    assert.equal(res.rows[0].color, "Black");
    assert.equal(res.unmatchedLines, 3);
  });

  test("kisa gecmis: etkin pencere veri gecmisine kisaltilir", () => {
    const res = computeForecast({ soldLines: [sold({ quantity: 10, createdAt: daysAgo(3) })], rules, stocks: [], openLines: [], now: NOW, windowDays: 90, targetWeeks: 4, coverageDays: 10 });
    assert.equal(res.effectiveDays, 10);
    assert.equal(res.rows[0].perDay, 1);
    const full = computeForecast({ soldLines: [sold({ quantity: 10, createdAt: daysAgo(3) })], rules, stocks: [], openLines: [], now: NOW, windowDays: 90, targetWeeks: 4 });
    assert.equal(full.effectiveDays, 90);
  });

  test("bos girdi", () => {
    const res = computeForecast({ soldLines: [], rules, stocks: [], openLines: [], now: NOW, windowDays: 30, targetWeeks: 4 });
    assert.deepEqual(res.rows, []);
    assert.equal(res.unmatchedLines, 0);
  });
});

describe("yardimcilar", () => {
  test("secim ayristirma", () => {
    assert.equal(parseForecastWindow("90"), 90);
    assert.equal(parseForecastWindow("7"), 60);
    assert.equal(parseForecastWindow(undefined), 60);
    assert.equal(parseForecastWeeks("8"), 8);
    assert.equal(parseForecastWeeks("3"), 4);
  });
  test("disa aktarma satirlari: urun adi, yuvarlama, yalnizca siparis", () => {
    const res = computeForecast({
      soldLines: [sold({ quantity: 10, color: "Black" }), sold({ quantity: 10, color: "Navy" })],
      rules,
      stocks: [{ productId: "cc1717", color: "Navy", size: "M", quantity: 500 }],
      openLines: [],
      now: NOW,
      windowDays: 30,
      targetWeeks: 4,
    });
    const all = forecastExportRows(res.rows, [{ id: "cc1717", name: "Comfort Colors 1717", supplierCode: "CC-1717" }]);
    assert.equal(all.length, 2);
    assert.equal(all[0].product, "Comfort Colors 1717");
    assert.equal(all[0].supplierCode, "CC-1717");
    assert.equal(all[0].perWeek, 2.3);
    const only = forecastExportRows(res.rows, [], { onlyOrder: true });
    assert.deepEqual(only.map((r) => r.color), ["Black"]);
    assert.equal(only[0].product, "cc1717"); // urun adi bilinmiyorsa kimlik
  });
});

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { addDays, conversionRate, perfFlags, viewsSparkline, windowDelta, type StatSnapshot } from "./stats";

const TODAY = "2026-11-23";
const snap = (daysAgo: number, views: number, favorites = 0): StatSnapshot => ({ date: addDays(TODAY, -daysAgo), views, favorites });

describe("dönem farkları", () => {
  test("7 ve 30 günlük fark: pencere başlangıcındaki goruntuye göre", () => {
    const snaps = [snap(40, 100, 1), snap(30, 200, 3), snap(7, 380, 6), snap(0, 450, 9)];
    const d7 = windowDelta(snaps, 7, TODAY);
    assert.deepEqual([d7.views, d7.favorites, d7.partial], [70, 3, false]);
    const d30 = windowDelta(snaps, 30, TODAY);
    assert.deepEqual([d30.views, d30.favorites, d30.partial, d30.spanDays], [250, 6, false, 30]);
  });

  test("pencere başında goruntu yoksa en eskiye göre kısmi", () => {
    const d = windowDelta([snap(5, 100, 2), snap(0, 130, 4)], 30, TODAY);
    assert.deepEqual([d.views, d.favorites, d.partial, d.spanDays], [30, 2, true, 5]);
  });

  test("tek goruntu ya da hiç goruntu: fark bilinmez", () => {
    assert.equal(windowDelta([snap(0, 10)], 7, TODAY).views, null);
    assert.equal(windowDelta([], 7, TODAY).views, null);
  });

  test("gelecek tarihli goruntu yok sayılır; sayaç sıfırlanırsa görüntülenme negatif olmaz, favori olabilir", () => {
    const d = windowDelta([snap(8, 500, 10), snap(0, 20, 7), { date: addDays(TODAY, 3), views: 9999, favorites: 99 }], 7, TODAY);
    assert.equal(d.views, 0);
    assert.equal(d.favorites, -3);
  });
});

describe("sparkline ve dönüşüm", () => {
  test("günlük artışlar eskiden yeniye; boşluklar öncekini taşır", () => {
    const s = viewsSparkline([snap(4, 100), snap(2, 110), snap(0, 125)], 5, TODAY);
    assert.deepEqual(s, [0, 0, 10, 0, 15]);
    assert.equal(s.length, 5);
  });

  test("dönüşüm oranı", () => {
    assert.equal(conversionRate(2, 100), 0.02);
    assert.equal(conversionRate(2, 0), null);
    assert.equal(conversionRate(2, null), null);
  });
});

describe("bayraklar", () => {
  test("çok görülüyor ama satmıyor", () => {
    assert.deepEqual(perfFlags({ views30: 80, favorites30: 1, sales30: 0, active: true }), ["highViewsNoSales"]);
    assert.deepEqual(perfFlags({ views30: 80, favorites30: 1, sales30: 2, active: true }), []);
  });
  test("az görülüyor yalnız aktif ilanda", () => {
    assert.deepEqual(perfFlags({ views30: 3, favorites30: 0, sales30: 0, active: true }), ["lowViews"]);
    assert.deepEqual(perfFlags({ views30: 3, favorites30: 0, sales30: 0, active: false }), []);
  });
  test("favori çok satış yok", () => {
    assert.deepEqual(perfFlags({ views30: 30, favorites30: 6, sales30: 0, active: true }), ["favoritesNoSales"]);
  });
  test("veri yoksa bayrak yok", () => {
    assert.deepEqual(perfFlags({ views30: null, favorites30: null, sales30: 0, active: true }), []);
  });
});

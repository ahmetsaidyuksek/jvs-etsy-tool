// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/shop-stats/stats.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { computeDeltas, parseShopStats, statDay, type Snapshot } from "./stats";

const snap = (day: string, o: Partial<Snapshot> = {}): Snapshot => ({ day, numFavorers: 100, reviewCount: 10, reviewAverage: 4.8, soldCount: 200, activeListings: 50, ...o });

describe("parseShopStats", () => {
  test("getShop alanlari (review_count/average null olabilir)", () => {
    assert.deepEqual(parseShopStats({ num_favorers: 321, review_count: 12, review_average: 4.75, transaction_sold_count: 640, listing_active_count: 88 }), {
      numFavorers: 321,
      reviewCount: 12,
      reviewAverage: 4.75,
      soldCount: 640,
      activeListings: 88,
    });
    assert.deepEqual(parseShopStats({ review_count: null, review_average: null }), { numFavorers: null, reviewCount: null, reviewAverage: null, soldCount: null, activeListings: null });
  });
  test("statDay Europe/Istanbul takvim gunu", () => {
    assert.equal(statDay(new Date("2026-11-23T21:30:00Z")), "2026-11-24");
    assert.equal(statDay(new Date("2026-11-23T20:30:00Z")), "2026-11-23");
  });
});

describe("computeDeltas", () => {
  test("gecmis yoksa null", () => {
    assert.equal(computeDeltas([], snap("2026-11-20"), 7), null);
    assert.equal(computeDeltas([snap("2026-11-20")], snap("2026-11-20"), 7), null);
  });

  test("7 gun: hedef gunde ya da ondeki en son kayit taban", () => {
    const latest = snap("2026-11-20", { numFavorers: 130, reviewCount: 14, reviewAverage: 4.7, soldCount: 215, activeListings: 52 });
    const history = [snap("2026-11-10", { numFavorers: 90 }), snap("2026-11-12", { numFavorers: 110 }), snap("2026-11-18", { numFavorers: 125 }), latest];
    const d = computeDeltas(history, latest, 7)!;
    assert.equal(d.spanDays, 8); // 13 Kasim hedef -> en yakin onceki kayit 12 Kasim
    assert.equal(d.numFavorers, 20);
    assert.equal(d.reviewCount, 4);
    assert.equal(d.reviewAverage, -0.1);
    assert.equal(d.soldCount, 15);
    assert.equal(d.activeListings, 2);
  });

  test("hedeften kisa gecmis: en eski kayit, gercek aralik spanDays", () => {
    const latest = snap("2026-11-20", { numFavorers: 105 });
    const d = computeDeltas([snap("2026-11-18"), snap("2026-11-19", { numFavorers: 102 }), latest], latest, 30)!;
    assert.equal(d.spanDays, 2);
    assert.equal(d.numFavorers, 5);
  });

  test("null sayaclar fark vermez", () => {
    const latest = snap("2026-11-20", { reviewCount: null, reviewAverage: null });
    const d = computeDeltas([snap("2026-11-10"), latest], latest, 7)!;
    assert.equal(d.reviewCount, null);
    assert.equal(d.reviewAverage, null);
    assert.equal(d.numFavorers, 0);
  });

  test("30 gun ve 7 gun farkli taban secer", () => {
    const latest = snap("2026-11-30", { soldCount: 300 });
    const history = [snap("2026-10-30", { soldCount: 100 }), snap("2026-11-23", { soldCount: 250 }), latest];
    assert.equal(computeDeltas(history, latest, 7)!.soldCount, 50);
    assert.equal(computeDeltas(history, latest, 30)!.soldCount, 200);
  });
});

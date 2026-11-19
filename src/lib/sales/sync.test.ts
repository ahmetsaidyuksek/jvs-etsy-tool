// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sales/sync.test.ts
// Gecici SQLite veritabani + sahte Etsy API (yalnizca getShopReceipts); gercek dev.db'ye/Turso'ya/Etsy'ye dokunmaz.
import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { EtsyApi } from "@/lib/etsy/client";
import type { EtsyShopReceipt } from "@/lib/etsy/types";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

type Db = typeof import("@/lib/db").prisma;
let scratch: ScratchDb;
let prisma: Db;
let sync: typeof import("./sync");
let queries: typeof import("./queries");

const NOW = Date.parse("2026-11-10T12:00:00Z");
const DAY = 86_400_000;

function receipt(id: number, daysAgo: number, over: Partial<EtsyShopReceipt> = {}): EtsyShopReceipt {
  return {
    receipt_id: id,
    created_timestamp: Math.floor((NOW - daysAgo * DAY) / 1000),
    status: "Paid",
    is_paid: true,
    is_shipped: false,
    country_iso: "DE",
    grandtotal: { amount: 2599, divisor: 100, currency_code: "USD" },
    transactions: [
      {
        transaction_id: id * 10,
        title: "Tee",
        listing_id: 111,
        quantity: 1,
        price: { amount: 2099, divisor: 100, currency_code: "USD" },
        sku: "HAL-0001-CCT",
        variations: [
          { formatted_name: "Size", formatted_value: "M" },
          { formatted_name: "Color", formatted_value: "Black" },
          { formatted_name: "Design", formatted_value: "Design 2" },
        ],
      },
    ],
    ...over,
  };
}

function fakeApi(receipts: EtsyShopReceipt[], calls: { minCreated?: number; offset?: number }[] = []): EtsyApi {
  return {
    getShopReceipts: async (q: { minCreated?: number; limit?: number; offset?: number }) => {
      calls.push({ minCreated: q.minCreated, offset: q.offset });
      const all = receipts.filter((r) => (q.minCreated ? r.created_timestamp >= q.minCreated : true));
      const limit = q.limit ?? 100;
      return { count: all.length, results: all.slice(q.offset ?? 0, (q.offset ?? 0) + limit) };
    },
  } as unknown as EtsyApi;
}

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  ({ prisma } = await import("@/lib/db"));
  sync = await import("./sync");
  queries = await import("./queries");
});
after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});
beforeEach(async () => {
  for (const t of ["EtsyTransaction", "EtsyReceipt", "ActivityLog", "Listing", "Sku", "Section", "ListingProfile"]) await scratch.client.execute(`DELETE FROM "${t}"`);
});

describe("syncSales", () => {
  test("ilk senkron 365 gun, esler, Basildi korunur, tekrar calistirma kopya uretmez", async () => {
    const section = await prisma.section.create({ data: { name: "Halloween", code: "HAL" } });
    const sku = await prisma.sku.create({ data: { sectionId: section.id, number: 1, code: "HAL-0001", displayName: "HAL-0001" } });
    const profile = await prisma.listingProfile.create({
      data: { name: "Tee", description: "d", price: 2000, baseCostCents: 800, sizeOptions: JSON.stringify([{ value: "M", priceCents: null, costCents: 900 }]) },
    });
    const l = await prisma.listing.create({
      data: { title: "Pumpkin", description: "d", price: 2000, etsyListingId: "111", sku: "HAL-0001-CCT", state: "active", sectionId: section.id, skuId: sku.id, profileId: profile.id },
    });

    const calls: { minCreated?: number }[] = [];
    const api = fakeApi([receipt(1001, 2), receipt(1002, 400)], calls);
    const r1 = await sync.syncSales({ api, nowMs: NOW });
    assert.equal(calls[0].minCreated, Math.floor((NOW - 365 * DAY) / 1000));
    assert.equal(r1.receipts, 1); // 400 gunluk pencere disinda
    assert.equal(r1.newReceipts, 1);

    const tx = await prisma.etsyTransaction.findMany();
    assert.equal(tx.length, 1);
    assert.equal(tx[0].listingId, l.id);
    assert.equal(tx[0].skuCode, "HAL-0001");
    assert.equal(tx[0].profileId, profile.id);
    assert.equal(tx[0].designNumber, 2);
    assert.equal(tx[0].color, "Black");
    assert.equal(tx[0].size, "M");
    const rc = await prisma.etsyReceipt.findFirstOrThrow();
    assert.equal(rc.country, "DE");
    assert.equal(rc.isShipped, false);

    // Yerel Basildi isareti
    await prisma.etsyTransaction.update({ where: { id: tx[0].id }, data: { printed: true, printedAt: new Date() } });

    // Ikinci senkron: artimli pencere; siparis simdi gonderilmis; yeni siparis eklenir
    const calls2: { minCreated?: number }[] = [];
    const r2 = await sync.syncSales({ api: fakeApi([receipt(1001, 2, { is_shipped: true }), receipt(1003, 1)], calls2), nowMs: NOW });
    assert.ok(calls2[0].minCreated! > Math.floor((NOW - 365 * DAY) / 1000));
    assert.equal(r2.newReceipts, 1);
    assert.equal(await prisma.etsyReceipt.count(), 2);
    assert.equal(await prisma.etsyTransaction.count(), 2);
    assert.equal((await prisma.etsyReceipt.findUniqueOrThrow({ where: { receiptId: "1001" } })).isShipped, true);
    assert.equal((await prisma.etsyTransaction.findUniqueOrThrow({ where: { transactionId: "10010" } })).printed, true);

    // Gunluk kaydi
    const log = await prisma.activityLog.findMany({ where: { action: "sync.sales" } });
    assert.equal(log.length, 2);

    // Sorgular
    const open = await queries.loadOpenItems("unprinted");
    assert.deepEqual(open.map((o) => o.receiptId), ["1003"]);
    assert.equal(open[0].profileName, "Tee");
    assert.equal((await queries.loadOpenItems("all")).length, 1); // 1001 gonderildi
    const orders = await queries.loadOrders(NOW - 30 * DAY, NOW + DAY);
    assert.equal(orders.length, 2);
    assert.equal(orders[0].lines[0].unitCostCents, 900); // M bedeni maliyeti
    assert.equal(orders[0].lines[0].sectionName, "Halloween");
    const unsold = await queries.loadUnsold(60, NOW);
    assert.equal(unsold.listings.length, 0);
  });

  test("sayfalama ve eslesmeyen kalem", async () => {
    const many = Array.from({ length: 230 }, (_, i) => receipt(2000 + i, 1, { transactions: [{ transaction_id: 90000 + i, title: "x", listing_id: 777, quantity: 1, price: { amount: 100, divisor: 100, currency_code: "USD" } }] }));
    const calls: { offset?: number }[] = [];
    const r = await sync.syncSales({ api: fakeApi(many, calls), nowMs: NOW });
    assert.equal(r.receipts, 230);
    assert.deepEqual(calls.map((c) => c.offset), [0, 100, 200]);
    const t = await prisma.etsyTransaction.findFirstOrThrow();
    assert.equal(t.listingId, null);
    assert.equal(t.profileId, null);
  });

  test("API hatasi Gunluk'e error yazar ve atar", async () => {
    const api = { getShopReceipts: async () => Promise.reject(new Error("boom")) } as unknown as EtsyApi;
    await assert.rejects(sync.syncSales({ api, nowMs: NOW }));
    const log = await prisma.activityLog.findFirstOrThrow({ where: { action: "sync.sales" } });
    assert.equal(log.level, "error");
  });
});

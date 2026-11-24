// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/ledger/sync.test.ts
// Gecici SQLite veritabani + sahte Etsy API nesnesi (ag yok); gercek dev.db'ye/Turso'ya/Etsy'ye dokunmaz.
import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { EtsyApi } from "@/lib/etsy/client";
import type { EtsyLedgerEntryRaw, EtsyShopReview } from "@/lib/etsy/types";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

type Db = typeof import("@/lib/db").prisma;
let scratch: ScratchDb;
let prisma: Db;
let ledger: typeof import("./sync");
let reviews: typeof import("@/lib/reviews/sync");
let stats: typeof import("@/lib/shop-stats/service");

const NOW = Date.parse("2026-11-10T12:00:00Z");
const DAY = 86_400_000;
const ts = (daysAgo: number) => Math.floor((NOW - daysAgo * DAY) / 1000);

function entry(id: number, daysAgo: number, amount = -100, over: Partial<EtsyLedgerEntryRaw> = {}): EtsyLedgerEntryRaw {
  return { entry_id: id, amount, currency: "USD", description: "Transaction fee", created_timestamp: ts(daysAgo), ledger_type: "FEE", reference_type: "transaction", ...over };
}

function ledgerApi(all: EtsyLedgerEntryRaw[], calls: { minCreated: number; maxCreated: number; offset?: number }[] = []): EtsyApi {
  return {
    getShopLedgerEntries: async (q: { minCreated: number; maxCreated: number; limit?: number; offset?: number }) => {
      calls.push({ minCreated: q.minCreated, maxCreated: q.maxCreated, offset: q.offset });
      const inWin = all.filter((e) => e.created_timestamp! >= q.minCreated && e.created_timestamp! <= q.maxCreated);
      const limit = q.limit ?? 100;
      return { count: inWin.length, results: inWin.slice(q.offset ?? 0, (q.offset ?? 0) + limit) };
    },
  } as unknown as EtsyApi;
}

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  ({ prisma } = await import("@/lib/db"));
  ledger = await import("./sync");
  reviews = await import("@/lib/reviews/sync");
  stats = await import("@/lib/shop-stats/service");
});
after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});
beforeEach(async () => {
  for (const t of ["EtsyLedgerEntry", "EtsyReview", "ShopStatSnapshot", "ActivityLog", "Setting"]) await scratch.client.execute(`DELETE FROM "${t}"`);
});

describe("syncLedger", () => {
  test("ilk senkron 365 gunu 30 gunluk pencerelerle okur, kopya uretmez; sonraki senkron kalinan yerden artimli", async () => {
    const calls: { minCreated: number; maxCreated: number }[] = [];
    const all = [entry(1, 2), entry(2, 40), entry(3, 300), entry(4, 400)];
    const r1 = await ledger.syncLedger({ api: ledgerApi(all, calls), nowMs: NOW });
    assert.equal(r1.entries, 3); // 400 gunluk kayit penceredisi
    assert.equal(r1.newEntries, 3);
    assert.equal(r1.truncated, false);
    assert.ok(calls.length >= 12);
    assert.equal(calls[0].minCreated, Math.floor(NOW / 1000) - 365 * 86_400);
    assert.ok(calls.every((c) => c.maxCreated >= c.minCreated));

    const calls2: { minCreated: number; maxCreated: number }[] = [];
    const r2 = await ledger.syncLedger({ api: ledgerApi([...all, entry(5, 0.5)], calls2), nowMs: NOW });
    assert.equal(r2.newEntries, 1);
    assert.equal(calls2[0].minCreated, ts(2) - 86_400); // en son kayit - 1 gun
    assert.equal(await prisma.etsyLedgerEntry.count(), 4);
  });

  test("tutar isaretli saklanir; siniflandirmada kullanilan alanlar yazilir", async () => {
    await ledger.syncLedger({ api: ledgerApi([entry(9, 1, 2599, { ledger_type: "PAYMENT", description: "Payment for order 7", balance: 5000 })]), nowMs: NOW });
    const row = await prisma.etsyLedgerEntry.findUniqueOrThrow({ where: { entryId: "9" } });
    assert.equal(row.amountCents, 2599);
    assert.equal(row.balanceCents, 5000);
    assert.equal(row.ledgerType, "PAYMENT");
    assert.equal(row.description, "Payment for order 7");
  });

  test("sure butcesi biterse yarim pencere yazilmaz ve truncated doner", async () => {
    const r = await ledger.syncLedger({ api: ledgerApi([entry(1, 2)]), nowMs: NOW, budgetMs: -1 });
    assert.equal(r.truncated, true);
    assert.equal(await prisma.etsyLedgerEntry.count(), 0);
  });
});

function review(tx: number, daysAgo: number, over: Partial<EtsyShopReview> = {}): EtsyShopReview {
  return { listing_id: 111, transaction_id: tx, rating: 2, review: "too small", created_timestamp: ts(daysAgo), updated_timestamp: ts(daysAgo), ...over };
}

describe("syncReviews", () => {
  test("ilk senkron tum yorumlari okur (min_created yok); sonra artimli; seenAt korunur", async () => {
    const calls: { minCreated?: number }[] = [];
    const all = [review(1, 5), review(2, 100)];
    const api = (extra: EtsyShopReview[] = []) =>
      ({
        getShopReviews: async (q: { minCreated?: number; limit?: number; offset?: number }) => {
          calls.push({ minCreated: q.minCreated });
          const list = [...all, ...extra].filter((r) => (q.minCreated ? r.created_timestamp! >= q.minCreated : true));
          return { count: list.length, results: list.slice(q.offset ?? 0, (q.offset ?? 0) + (q.limit ?? 100)) };
        },
      }) as unknown as EtsyApi;

    const r1 = await reviews.syncReviews({ api: api() });
    assert.equal(r1.newReviews, 2);
    assert.equal(r1.full, true);
    assert.equal(calls[0].minCreated, undefined);

    await prisma.etsyReview.updateMany({ data: { seenAt: new Date() } });
    const r2 = await reviews.syncReviews({ api: api([review(3, 1)]) });
    assert.equal(r2.full, false);
    assert.equal(r2.newReviews, 1);
    assert.ok(calls[calls.length - 1].minCreated !== undefined);
    const seen = await prisma.etsyReview.findMany({ where: { transactionId: { in: ["1", "2"] } } });
    assert.ok(seen.every((r) => r.seenAt !== null)); // yeniden yazilsa da "gordum" korunur
    assert.equal(await prisma.etsyReview.count(), 3);
  });
});

describe("recordShopStats", () => {
  test("gunde bir satir (ayni gun upsert), Europe/Istanbul gunu", async () => {
    const shop = (fav: number) => ({ getShop: async () => ({ num_favorers: fav, review_count: 5, review_average: 4.6, transaction_sold_count: 80, listing_active_count: 40 }) }) as unknown as EtsyApi;
    const now = new Date("2026-11-10T21:30:00Z"); // Istanbul'da 11 Kasim
    const a = await stats.recordShopStats({ api: shop(10), now });
    assert.equal(a.day, "2026-11-11");
    await stats.recordShopStats({ api: shop(12), now });
    await stats.recordShopStats({ api: shop(20), now: new Date("2026-11-12T10:00:00Z") });
    const rows = await prisma.shopStatSnapshot.findMany({ orderBy: { day: "asc" } });
    assert.equal(rows.length, 2);
    assert.equal(rows[0].numFavorers, 12);
    const view = await stats.loadShopStatsView();
    assert.equal(view?.latest.numFavorers, 20);
    assert.equal(view?.d7?.numFavorers, 8);
  });
});

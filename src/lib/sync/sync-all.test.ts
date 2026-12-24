// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sync/sync-all.test.ts
//
// Gecici SQLite + sahte (yalniz okuma) Etsy API'si. Etsy'ye yazma yolu sahte API'de HIC yoktur;
// okuma disindaki her erisim hata verir.
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope } from "../../test-support/business-test";
import assert from "node:assert/strict";
import { after, before, describe } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";
import type { EtsyListingState, EtsyShopListing } from "@/lib/etsy/types";

type Db = typeof import("@/lib/db").prisma;
let scratch: ScratchDb;
let prisma: Db;
let syncAll: typeof import("./sync-all");

function etsyListing(id: number, state: EtsyListingState, title = `Etsy ${id}`): EtsyShopListing {
  return {
    listing_id: id, user_id: 1, shop_id: 9, title, description: `Etsy desc ${id}`, state, quantity: 3,
    price: { amount: 2500, divisor: 100, currency_code: "USD" }, views: 0, num_favorers: 0, tags: ["a"], materials: [],
    taxonomy_id: 1, who_made: "i_did", when_made: "made_to_order", is_supply: false, shipping_profile_id: null,
    created_timestamp: 1, last_modified_timestamp: 1,
    images: [{ listing_id: id, listing_image_id: id * 10, rank: 1, url_570xN: "https://x/570.jpg", url_fullxfull: "https://x/full.jpg" }],
  };
}

/** Yalniz getShopListings var; baska her yonteme erisim yazma denemesi sayilir ve patlar. */
function fakeApi(byState: Partial<Record<EtsyListingState, EtsyShopListing[]>>, opts: { failOn?: EtsyListingState } = {}) {
  const calls: { state?: string; offset?: number; limit?: number }[] = [];
  const target = {
    async getShopListings(q: { state?: EtsyListingState; limit?: number; offset?: number }) {
      calls.push(q);
      if (q.state && q.state === opts.failOn) throw new Error("boom");
      const all = (q.state && byState[q.state]) || [];
      const offset = q.offset ?? 0;
      return { count: all.length, results: all.slice(offset, offset + (q.limit ?? 100)) };
    },
  };
  const api = new Proxy(target, {
    get(t, prop) {
      if (prop === "getShopListings") return t.getShopListings;
      throw new Error(`Yazma/okuma disi API erisimi: ${String(prop)}`);
    },
  });
  return { api, calls };
}

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  ({ prisma } = await import("@/lib/db"));
  syncAll = await import("./sync-all");
});
after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});

async function reset() {
  await prisma.listing.deleteMany();
}
const base = { price: 1000 };

describe("classifyListing", () => {
  test("yalniz origin app + etsyCreatedAt dolu olan 'status-only'", () => {
    const ref = { id: "1", origin: "app", etsyCreatedAt: new Date(), state: "draft", etsyMissingAt: null };
    assert.equal(syncAll.classifyListing(ref), "status-only");
    assert.equal(syncAll.classifyListing({ ...ref, etsyCreatedAt: null }), "upsert-imported");
    assert.equal(syncAll.classifyListing({ ...ref, origin: "imported" }), "upsert-imported");
    assert.equal(syncAll.classifyListing(undefined), "upsert-imported");
  });
});

describe("runSyncAll", () => {
  test("a foreign or failed later page leaves the last successful mirror intact", async () => {
    await reset();
    const first = etsyListing(9087, "active", "Old title");
    await syncAll.runSyncAll(fakeApi({ active: [first] }).api);
    const changed = { ...first, title: "New title" };
    const foreign = { ...etsyListing(9088, "draft"), shop_id: 44 };
    await assert.rejects(syncAll.runSyncAll(fakeApi({ active: [changed], draft: [foreign] }).api), /shop/);
    await assert.rejects(syncAll.runSyncAll(fakeApi({ active: [changed] }, { failOn: "expired" }).api), /boom/);
    assert.deepEqual(await prisma.listing.findMany({ select: { title: true } }), [{ title: "Old title" }]);
  });

  test("tum durumlar sayfalanarak okunur; yeni ilan imported olarak olusur", async () => {
    await reset();
    const many = Array.from({ length: 150 }, (_, i) => etsyListing(1000 + i, "active"));
    const { api, calls } = fakeApi({
      active: many,
      draft: [etsyListing(2000, "draft")],
      inactive: [etsyListing(2001, "inactive")],
      sold_out: [etsyListing(2002, "sold_out")],
      expired: [etsyListing(2003, "expired")],
    });
    const s = await syncAll.runSyncAll(api);
    assert.equal(s.created, 154);
    assert.equal(s.updated, 0);
    assert.deepEqual([...new Set(calls.map((c) => c.state))], ["active", "draft", "inactive", "sold_out", "expired"]);
    assert.equal(calls.filter((c) => c.state === "active").length, 2); // 100 + 50
    const row = await prisma.listing.findUnique({ where: { etsyListingId: "2002" } });
    assert.equal(row?.origin, "imported");
    assert.equal(row?.state, "sold_out");
    // ikinci calisma: ayni ilan guncellenir, digerleri bulunamadi olur
    const s2 = await syncAll.runSyncAll(fakeApi({ draft: [etsyListing(2000, "draft")] }).api);
    assert.equal(s2.updated, 1);
    assert.equal(s2.missing, 153);
  });

  test("uygulama ilani: yalniz durum/lastSyncedAt; icerik, gorsel, origin ve syncStatus ezilmez", async () => {
    await reset();
    const created = await prisma.listing.create({
      data: {
        ...base, title: "{title} {sku}", description: "TEMPLATE {sku}", etsyListingId: "5555", origin: "app", etsyCreatedAt: new Date(),
        state: "draft", syncStatus: "dirty", priceMatrix: '[{"keys":["S"],"priceCents":100}]', tags: '["mine"]',
        images: { create: [{ url: "/api/drive/thumb/abc", driveFileId: "abc", source: "mockup", rank: 1 }] },
        variations: { create: [{ propertyName: "Size", value: "S", position: 0 }] },
        etsyMissingAt: new Date(),
      },
    });
    const { api } = fakeApi({ active: [etsyListing(5555, "active", "Etsy title")] });
    const s = await syncAll.runSyncAll(api);
    assert.equal(s.appStatusUpdated, 1);
    assert.equal(s.created + s.updated, 0);
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: created.id }, include: { images: true, variations: true } });
    assert.equal(row.state, "active");
    assert.equal(row.title, "{title} {sku}");
    assert.equal(row.description, "TEMPLATE {sku}");
    assert.equal(row.origin, "app");
    assert.equal(row.syncStatus, "dirty");
    assert.equal(row.priceMatrix, '[{"keys":["S"],"priceCents":100}]');
    assert.equal(row.tags, '["mine"]');
    assert.equal(row.images.length, 1);
    assert.equal(row.images[0].driveFileId, "abc");
    assert.equal(row.variations.length, 1);
    assert.ok(row.lastSyncedAt);
    assert.equal(row.etsyMissingAt, null);
    // degismeyen ikinci calisma
    const s2 = await syncAll.runSyncAll(fakeApi({ active: [etsyListing(5555, "active")] }).api);
    assert.equal(s2.unchanged, 1);
    assert.equal(s2.appStatusUpdated, 0);
  });

  test("upsertFromEtsy dogrudan cagrilsa bile uygulama ilaninin icerigini ezmez", async () => {
    await reset();
    const { upsertFromEtsy } = await import("./listings");
    const l = await prisma.listing.create({
      data: { ...base, title: "T", description: "D", etsyListingId: "6001", origin: "app", etsyCreatedAt: new Date(), state: "draft" },
    });
    assert.equal(await upsertFromEtsy(etsyListing(6001, "active", "Other")), true);
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: l.id } });
    assert.equal(row.title, "T");
    assert.equal(row.state, "active");
  });

  test("Etsy de donmeyen ilan etsyMissingAt alir, silinmez; geri gelince temizlenir", async () => {
    await reset();
    await prisma.listing.create({ data: { ...base, title: "Imp", description: "d", etsyListingId: "7001", origin: "imported" } });
    await prisma.listing.create({ data: { ...base, title: "App", description: "d", etsyListingId: "7002", origin: "app", etsyCreatedAt: new Date() } });
    await prisma.listing.create({ data: { ...base, title: "Local only", description: "d", origin: "app" } });
    const s = await syncAll.runSyncAll(fakeApi({}).api);
    assert.equal(s.missing, 2);
    assert.equal(s.missingListings.length, 2);
    assert.equal(await prisma.listing.count(), 3);
    const local = await prisma.listing.findFirstOrThrow({ where: { title: "Local only" } });
    assert.equal(local.etsyMissingAt, null);
    // geri geldiler
    const s2 = await syncAll.runSyncAll(fakeApi({ active: [etsyListing(7001, "active"), etsyListing(7002, "inactive")] }).api);
    assert.equal(s2.missing, 0);
    assert.equal((await prisma.listing.findMany({ where: { etsyMissingAt: { not: null } } })).length, 0);
  });

  test("bir durum sorgusu hata verirse hicbir ilan bulunamadi isaretlenmez", async () => {
    await reset();
    await prisma.listing.create({ data: { ...base, title: "Imp", description: "d", etsyListingId: "8001", origin: "imported" } });
    await assert.rejects(syncAll.runSyncAll(fakeApi({}, { failOn: "expired" }).api), /boom/);
    assert.equal((await prisma.listing.findFirstOrThrow({ where: { etsyListingId: "8001" } })).etsyMissingAt, null);
  });

  test("ayni ilan iki durumda donse bir kez islenir; yazma yolu hic kullanilmaz (Proxy patlardi)", async () => {
    await reset();
    const { api, calls } = fakeApi({ active: [etsyListing(9001, "active")], inactive: [etsyListing(9001, "inactive")] });
    const s = await syncAll.runSyncAll(api);
    assert.equal(s.created, 1);
    assert.equal(calls.length, 5);
  });
});

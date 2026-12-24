// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/etsy/ownership.test.ts
//
// Gerçek (geçici) SQLite veritabanı + sahte fetch. Genel yazma kilidi YALNIZCA bu testte, RealEtsyApi'ye
// enjekte edilen test geçersiz kılmasıyla (writesEnabled) açılır; write-guard.ts değiştirilmez.
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope, inBusinessScope } from "../../test-support/business-test";
import assert from "node:assert/strict";
import { after, before, describe } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";
import type { EtsyApi, EtsyTestOverrides } from "./client";

type Db = typeof import("@/lib/db").prisma;
type Calls = { method: string; url: string }[];

let scratch: ScratchDb;
let prisma: Db;
let RealEtsyApi: typeof import("./client").RealEtsyApi;
let EtsyApiError: typeof import("./client").EtsyApiError;
let EtsyOwnershipError: typeof import("./ownership-core").EtsyOwnershipError;
let assertAppOwnedListing: typeof import("./ownership").assertAppOwnedListing;
let assertAppOwnedSection: typeof import("./ownership").assertAppOwnedSection;
let repo: typeof import("@/lib/repositories/listings");
let sections: typeof import("@/lib/repositories/sections");
let sync: typeof import("@/lib/sync/listings");
let bulkSave: typeof import("@/lib/bulk/save");

const IMPORTED_ID = "111111";
const APP_ID = "222222";
const NO_ETSY_CREATED_ID = "333333"; // origin app ama etsyCreatedAt yok (olmaması gereken durum)
const IMPORTED_SECTION = "901";
const APP_SECTION = "902";

function makeApi(over: EtsyTestOverrides = {}) {
  const calls: Calls = [];
  const fakeFetch = (async (input: URL | string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? "GET", url: String(input) });
    return new Response(JSON.stringify({ listing_id: 777, results: [] }), { status: 200 });
  }) as typeof fetch;
  const store = {
    load: async () => ({ accessToken: "t", refreshToken: "r", expiresAt: new Date(Date.now() + 3_600_000) }),
    save: async () => {},
  };
  const api = new RealEtsyApi(store, "9", { writesEnabled: true, fetch: fakeFetch, ...over });
  return { api, calls };
}

test("seller taxonomy uses only a read-only GET and does not load OAuth tokens", async () => {
  const fakeFetch = (async (input: URL | string, init?: RequestInit) => {
    assert.match(String(input), /\/seller-taxonomy\/nodes$/);
    assert.equal(init?.method, "GET");
    assert.equal(new Headers(init?.headers).has("Authorization"), false);
    return new Response(JSON.stringify({ results: [{ id: 1, name: "Clothing", children: [] }] }), { status: 200 });
  }) as typeof fetch;
  const api = new RealEtsyApi({
    load: async () => { throw new Error("Unexpected OAuth token load"); },
    save: async () => { throw new Error("Unexpected OAuth token save"); },
  }, null, { fetch: fakeFetch });
  assert.equal((await api.getSellerTaxonomyNodes())[0].name, "Clothing");
});

const baseListing = { description: "d", price: 1000 };

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  await inBusinessScope(async () => {
    ({ prisma } = await import("@/lib/db"));
    ({ RealEtsyApi, EtsyApiError } = await import("./client"));
    ({ EtsyOwnershipError } = await import("./ownership-core"));
    ({ assertAppOwnedListing, assertAppOwnedSection } = await import("./ownership"));
    repo = await import("@/lib/repositories/listings");
    sections = await import("@/lib/repositories/sections");
    sync = await import("@/lib/sync/listings");
    bulkSave = await import("@/lib/bulk/save");

    await prisma.listing.create({ data: { ...baseListing, title: "Imported", etsyListingId: IMPORTED_ID, origin: "imported" } });
    await prisma.listing.create({ data: { ...baseListing, title: "App created", etsyListingId: APP_ID, origin: "app", etsyCreatedAt: new Date() } });
    await prisma.listing.create({ data: { ...baseListing, title: "No created at", etsyListingId: NO_ETSY_CREATED_ID, origin: "app" } });
    await prisma.section.create({ data: { name: "Imported Sec", code: "IMS", etsySectionId: IMPORTED_SECTION, origin: "imported" } });
    await prisma.section.create({ data: { name: "App Sec", code: "APS", etsySectionId: APP_SECTION, origin: "app", etsyCreatedAt: new Date() } });
  });
});

after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});

/** Her ilan alt yolu için ilan kimliğiyle bir çağrı üretir. */
function listingCalls(api: EtsyApi, id: number): { name: string; run: () => Promise<unknown> }[] {
  return [
    { name: "PATCH güncelle", run: () => api.updateListing(id, { title: "x" }) },
    { name: "DELETE sil", run: () => api.deleteListing(id) },
    {
      name: "PUT envanter",
      run: () => api.updateListingInventory(id, { products: [], price_on_property: [], quantity_on_property: [], sku_on_property: [] }),
    },
    { name: "POST görsel", run: () => api.uploadListingImage(id, { data: Buffer.from("x"), filename: "a.jpg" }) },
    { name: "DELETE görsel", run: () => api.deleteListingImage(id, 55) },
    { name: "POST kişiselleştirme", run: () => api.updateListingPersonalization(id, { personalization_questions: [] }) },
    { name: "PUT özellik", run: () => api.updateListingProperty(id, 200, { value_ids: [1], values: ["a"] }) },
    { name: "PUT çeviri", run: () => api.updateListingTranslation(id, "de", { title: "t", description: "d", tags: ["a"] }) },
    { name: "POST çeviri", run: () => api.createListingTranslation(id, "de", { title: "t", description: "d" }) },
    {
      name: "POST varyasyon görselleri",
      run: () => api.updateVariationImages(id, { variation_images: [{ property_id: 514, value_id: 7, image_id: 9 }] }),
    },
  ];
}

describe("global yazma kilidi her şeyden önce çalışır", () => {
  test("varsayılan test ortamında yazma ağdan önce engellenir", async () => {
    const { api, calls } = makeApi({ writesEnabled: undefined });
    for (const c of listingCalls(api, Number(APP_ID))) {
      await assert.rejects(c.run(), (e: unknown) => e instanceof EtsyApiError && e.status === 403, c.name);
    }
    assert.equal(calls.length, 0);
  });
  test("kilit kapalıyken hiçbir yazma fetch'e ulaşmaz", async () => {
    const { api, calls } = makeApi({ writesEnabled: false });
    for (const c of listingCalls(api, Number(APP_ID))) {
      await assert.rejects(c.run(), (e: unknown) => e instanceof EtsyApiError && e.status === 403, c.name);
    }
    assert.equal(calls.length, 0);
  });
});

describe("içe aktarılan ilan: her yazma fetch'ten ÖNCE reddedilir", () => {
  for (const id of [IMPORTED_ID, NO_ETSY_CREATED_ID, "999999"]) {
    test(`ilan ${id} (içe aktarılan / etsyCreatedAt yok / bilinmeyen)`, async () => {
      const { api, calls } = makeApi();
      for (const c of listingCalls(api, Number(id))) {
        await assert.rejects(c.run(), (e: unknown) => e instanceof EtsyOwnershipError, c.name);
      }
      assert.equal(calls.length, 0, "fetch hiç çağrılmamalı");
    });
  }

  test("hata mesajı Türkçe ve açık", async () => {
    await assert.rejects(assertAppOwnedListing(IMPORTED_ID), {
      message: "This listing was imported from your shop. The app cannot edit or delete it on Etsy.",
    });
  });

  test("GET istekleri (okuma) etkilenmez", async () => {
    const { api, calls } = makeApi();
    await api.getListing(Number(IMPORTED_ID));
    await api.getListingInventory(Number(IMPORTED_ID));
    assert.equal(calls.length, 2);
    assert.ok(calls.every((c) => c.method === "GET"));
  });
});

describe("uygulamanın oluşturduğu ilan (origin app + etsyCreatedAt)", () => {
  test("sahiplik kontrolünden geçer ve istekler fetch'e ulaşır", async () => {
    await assert.doesNotReject(assertAppOwnedListing(APP_ID));
    const { api, calls } = makeApi();
    for (const c of listingCalls(api, Number(APP_ID))) await c.run();
    assert.equal(calls.length, 10);
    assert.deepEqual(
      calls.map((c) => c.method),
      ["PATCH", "DELETE", "PUT", "POST", "DELETE", "POST", "PUT", "PUT", "POST", "POST"],
    );
    assert.match(calls[7].url, new RegExp(`/application/shops/9/listings/${APP_ID}/translations/de$`));
    const vi = calls[9];
    assert.match(vi.url, new RegExp(`/application/shops/9/listings/${APP_ID}/variation-images$`));
  });

  test("mağaza düzeyinde ilan oluşturma serbest", async () => {
    const { api, calls } = makeApi();
    await api.createDraftListing({
      title: "t",
      description: "d",
      price: 10,
      quantity: 1,
      who_made: "i_did",
      when_made: "made_to_order",
      taxonomy_id: 1,
    } as never);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, "POST");
  });
});

describe("Etsy ilan silme (Silinenler/taslak silme): DELETE /listings/{id}", () => {
  test("içe aktarılan ilanın silinmesi fetch'ten ÖNCE reddedilir", async () => {
    const { api, calls } = makeApi();
    await assert.rejects(api.deleteListing(Number(IMPORTED_ID)), (e: unknown) => e instanceof EtsyOwnershipError);
    assert.equal(calls.length, 0);
  });

  test("bilinmeyen (veritabanında olmayan) ilanın silinmesi reddedilir", async () => {
    const { api, calls } = makeApi();
    await assert.rejects(api.deleteListing(424242), (e: unknown) => e instanceof EtsyOwnershipError);
    await assert.rejects(api.deleteListing(Number(NO_ETSY_CREATED_ID)), (e: unknown) => e instanceof EtsyOwnershipError);
    assert.equal(calls.length, 0);
  });

  test("uygulamanın kendi oluşturduğu ilanın silinmesine izin verilir (DELETE /listings/{id})", async () => {
    const { api, calls } = makeApi();
    await api.deleteListing(Number(APP_ID));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, "DELETE");
    assert.match(calls[0].url, new RegExp(`/application/listings/${APP_ID}$`));
  });

  test("yazma kilidi kapalıyken uygulama ilanı bile silinemez; yayınlama kilidi (ETSY_ALLOW_PUBLISH) kapalı kalır", async () => {
    const { api, calls } = makeApi({ writesEnabled: false });
    await assert.rejects(api.deleteListing(Number(APP_ID)), (e: unknown) => e instanceof EtsyApiError && e.status === 403);
    assert.equal(calls.length, 0);
    const { ETSY_ALLOW_PUBLISH } = await import("./write-guard");
    assert.equal(ETSY_ALLOW_PUBLISH, false);
  });

  test("taslak silme akışı: Etsy'de taslak değilse silme çağrısı yapılmaz, imported ilan hiç denenmez", async () => {
    const { deleteEtsyDrafts } = await import("@/lib/trash/etsy-drafts");
    const { api, calls } = makeApi();
    const states: Record<number, string> = { [Number(APP_ID)]: "active" };
    const port = {
      getState: async (id: number) => states[id] ?? null,
      remove: (id: number) => api.deleteListing(id),
    };
    const r = await deleteEtsyDrafts([{ listingId: "x", etsyListingId: APP_ID, title: "t" }], port, true);
    assert.equal(r.skipped.length, 1);
    assert.equal(calls.filter((c) => c.method === "DELETE").length, 0);
    // Yanlışlıkla imported bir ilan aday verilse bile istemci katmanı reddeder (fetch yok)
    states[Number(IMPORTED_ID)] = "draft";
    const r2 = await deleteEtsyDrafts([{ listingId: "y", etsyListingId: IMPORTED_ID, title: "i" }], port, true);
    assert.equal(r2.deleted.length, 0);
    assert.match(r2.skipped[0].reason, /was imported/);
    assert.equal(calls.filter((c) => c.method === "DELETE").length, 0);
  });
});

describe("state hiçbir gövdede gönderilmez", () => {
  test("state içeren güncelleme (active/draft/inactive) istek oluşturulmadan reddedilir (fetch yok)", async () => {
    const { api, calls } = makeApi();
    for (const state of ["active", "draft", "inactive"]) {
      await assert.rejects(api.updateListing(Number(APP_ID), { state } as never), /state/);
    }
    assert.equal(calls.length, 0);
  });

  test("yayın bayrağı (yalnızca test geçersiz kılmasıyla) açılsa bile state oluşturulamaz", async () => {
    const { api, calls } = makeApi({ allowPublish: true });
    await assert.rejects(api.updateListing(Number(APP_ID), { state: "active" } as never), /state/);
    assert.equal(calls.length, 0);
  });
});

describe("bölümler", () => {
  test("içe aktarılan bölüm güncelleme/silme reddedilir, oluşturma serbest", async () => {
    const { api, calls } = makeApi();
    const raw = api as unknown as { request: (p: string, o: object) => Promise<unknown> };
    for (const method of ["PUT", "PATCH", "DELETE", "POST"]) {
      await assert.rejects(
        raw.request(`/shops/9/sections/${IMPORTED_SECTION}`, { method }),
        (e: unknown) => e instanceof EtsyOwnershipError && /section was imported/.test((e as Error).message),
        method,
      );
    }
    await assert.rejects(raw.request("/shops/9/sections/424242", { method: "DELETE" }), EtsyOwnershipError);
    assert.equal(calls.length, 0);

    await assert.doesNotReject(assertAppOwnedSection(APP_SECTION));
    await raw.request(`/shops/9/sections/${APP_SECTION}`, { method: "PUT", json: { title: "x" } });
    await raw.request("/shops/9/sections", { method: "POST", json: { title: "yeni" } });
    assert.equal(calls.length, 2);
  });

  test("tanınmayan yazma yolları reddedilir (fail closed)", async () => {
    const { api, calls } = makeApi();
    const raw = api as unknown as { request: (p: string, o: object) => Promise<unknown> };
    await assert.rejects(raw.request("/shops/9/shipping-profiles/5", { method: "DELETE" }), EtsyOwnershipError);
    await assert.rejects(raw.request("/shops/9/listings/../shipping-profiles/5", { method: "DELETE" }), EtsyOwnershipError);
    assert.equal(calls.length, 0);
  });
});

describe("servis katmanı: push/delete içe aktarılan ilanı hemen reddeder", () => {
  test("pushListingToEtsy / deleteListingOnEtsy imported -> SyncError, kayıt değişmez", async () => {
    const before = await prisma.listing.findFirstOrThrow({ where: { etsyListingId: IMPORTED_ID } });
    await assert.rejects(sync.pushListingToEtsy(before.id), { name: "SyncError", message: /was imported/ });
    await assert.rejects(sync.deleteListingOnEtsy(before.id), { name: "SyncError", message: /was imported/ });
    const after = await prisma.listing.findFirstOrThrow({ where: { etsyListingId: IMPORTED_ID } });
    assert.deepEqual(after, before, "hiçbir yerel alan (syncStatus/syncError dahil) değişmemeli");
  });
});

describe("Etsy kimliği sunucu-sahiplidir", () => {
  test("recordEtsyListingCreated yalnızca boş etsyListingId + origin app'te çalışır", async () => {
    const fresh = await repo.createListing({ title: "Fresh App Listing", description: "d", price: 12 });
    assert.equal(fresh.etsyListingId, null);
    assert.equal(fresh.origin, "app");

    await repo.recordEtsyListingCreated(fresh.id, 4444);
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: fresh.id } });
    assert.equal(row.etsyListingId, "4444");
    assert.ok(row.etsyCreatedAt instanceof Date);
    await assert.doesNotReject(assertAppOwnedListing("4444"));

    // ikinci kez yazılamaz
    await assert.rejects(repo.recordEtsyListingCreated(fresh.id, 5555));
    // içe aktarılan satıra yazılamaz
    const imported = await prisma.listing.findFirstOrThrow({ where: { origin: "imported", etsyListingId: IMPORTED_ID } });
    await assert.rejects(repo.recordEtsyListingCreated(imported.id, 6666));
    await assert.rejects(repo.recordEtsyListingCreated(fresh.id, "abc"));
  });

  test("createListing / updateListing etsyListingId'yi istemciden kabul etmez", async () => {
    const l = await repo.createListing({ title: "Sneaky Listing", description: "d", price: 5, etsyListingId: "8888" } as never);
    assert.equal(l.etsyListingId, null);
    const u = await repo.updateListing(l.id, { title: "Sneaky Listing 2", etsyListingId: "8888" } as never, { source: "manual" });
    assert.equal(u?.etsyListingId, null);
  });

  test("recordEtsySectionCreated yalnızca app + boş etsySectionId", async () => {
    const s = await prisma.section.create({ data: { name: "Fresh Sec", code: "FRS" } });
    await sections.recordEtsySectionCreated(s.id, 5001);
    const row = await prisma.section.findUniqueOrThrow({ where: { id: s.id } });
    assert.equal(row.etsySectionId, "5001");
    assert.ok(row.etsyCreatedAt);
    await assert.rejects(sections.recordEtsySectionCreated(s.id, 5002));
    const imp = await prisma.section.findFirstOrThrow({ where: { etsySectionId: IMPORTED_SECTION } });
    await assert.rejects(sections.recordEtsySectionCreated(imp.id, 5003));
  });
});

describe("içe aktarılan ilan uygulamada da salt okunur", () => {
  test("updateListing reddeder", async () => {
    const imp = await prisma.listing.findFirstOrThrow({ where: { etsyListingId: IMPORTED_ID } });
    await assert.rejects(
      repo.updateListing(imp.id, { title: "Changed title" }, { source: "manual" }),
      repo.ImportedListingReadOnlyError,
    );
    await assert.rejects(repo.replaceListingDriveMedia(imp.id, [], null), repo.ImportedListingReadOnlyError);
    const same = await prisma.listing.findUniqueOrThrow({ where: { id: imp.id } });
    assert.equal(same.title, "Imported");
  });

  test("toplu kaydetme içe aktarılan satırları atlar, uygulama satırlarını kaydeder", async () => {
    const { emptyRow } = await import("@/lib/bulk/columns");
    const imp = await prisma.listing.findFirstOrThrow({ where: { etsyListingId: IMPORTED_ID } });
    const mk = (over: Record<string, string>) => ({
      ...emptyRow(),
      title: "Bulk Title Edited",
      description: "desc",
      price: "20",
      quantity: "1",
      sku: "BULK-1",
      ...over,
    });
    const app = await repo.createListing({ title: "Bulk app", description: "d", price: 9, sku: "APP-SKU" });
    const res = await bulkSave.saveBulkRows([
      { clientKey: "a", id: imp.id, row: mk({ sku: "IMP-X" }) },
      { clientKey: "b", id: app.id, row: mk({ sku: "APP-SKU" }) },
      { clientKey: "c", id: null, row: mk({ sku: "NEW-SKU" }) },
    ]);
    assert.ok(res.ok);
    if (!res.ok) return;
    const by = new Map(res.results.map((r) => [r.clientKey, r]));
    assert.equal(by.get("a")?.ok, false);
    assert.match(by.get("a")?.error ?? "", /read-only/);
    assert.equal(by.get("b")?.ok, true);
    assert.equal(by.get("c")?.ok, true);
    const same = await prisma.listing.findUniqueOrThrow({ where: { id: imp.id } });
    assert.equal(same.title, "Imported");
    assert.equal(same.sku, null);
  });

  test("SKU'su içe aktarılan bir ilanla eşleşen id'siz satır o ilanı değiştirmez", async () => {
    const { emptyRow } = await import("@/lib/bulk/columns");
    await prisma.listing.updateMany({ where: { etsyListingId: IMPORTED_ID }, data: { sku: "IMP-SKU" } });
    const res = await bulkSave.saveBulkRows([
      { clientKey: "z", id: null, row: { ...emptyRow(), title: "Hijack Title", description: "d", price: "10", quantity: "1", sku: "IMP-SKU" } },
    ]);
    assert.ok(res.ok);
    if (!res.ok) return;
    assert.equal(res.results[0].ok, false);
    const same = await prisma.listing.findFirstOrThrow({ where: { etsyListingId: IMPORTED_ID } });
    assert.equal(same.title, "Imported");
  });

  test("listeleme kaynağa göre filtrelenir", async () => {
    const imported = await repo.listListings({ origin: "imported" });
    assert.ok(imported.length >= 1 && imported.every((l) => l.origin === "imported"));
    const app = await repo.listListings({ origin: "app" });
    assert.ok(app.length >= 1 && app.every((l) => l.origin === "app"));
    const full = await repo.listListingsFull({ origin: "imported" });
    assert.ok(full.every((l) => l.origin === "imported"));
  });
});

describe("içe aktarma yolu origin=imported yazar", () => {
  const remote = (id: number, title: string) =>
    ({
      listing_id: id,
      shop_id: 9,
      title,
      description: "d",
      price: { amount: 1999, divisor: 100, currency_code: "USD" },
      quantity: 3,
      skus: [],
      tags: [],
      materials: [],
      state: "active",
      taxonomy_id: 1,
      who_made: "i_did",
      when_made: "made_to_order",
      is_supply: false,
      type: "physical",
      images: [],
    }) as never;

  test("yeni ilan imported olur; yeniden içe aktarma da imported tutar", async () => {
    assert.equal(await sync.upsertFromEtsy(remote(70001, "Brand new from shop")), false);
    let row = await prisma.listing.findUniqueOrThrow({ where: { etsyListingId: "70001" } });
    assert.equal(row.origin, "imported");
    assert.equal(row.etsyCreatedAt, null);

    // origin yanlışlıkla "app" iken güncellenen (etsyCreatedAt boş) kayıt imported'a döner
    await prisma.listing.update({ where: { id: row.id }, data: { origin: "app" } });
    assert.equal(await sync.upsertFromEtsy(remote(70001, "Updated from shop")), true);
    row = await prisma.listing.findUniqueOrThrow({ where: { etsyListingId: "70001" } });
    assert.equal(row.origin, "imported");
    assert.equal(row.title, "Updated from shop");
  });

  test("uygulamanın kendi oluşturduğu ilan (etsyCreatedAt dolu) yeniden okunsa da app kalır", async () => {
    assert.equal(await sync.upsertFromEtsy(remote(Number(APP_ID), "Seen again")), true);
    const row = await prisma.listing.findUniqueOrThrow({ where: { etsyListingId: APP_ID } });
    assert.equal(row.origin, "app");
    assert.ok(row.etsyCreatedAt);
  });

  test("section refresh isolates shops and keeps folders separate even for identical titles", async () => {
    const { refreshShopSections, readSectionSnapshot } = await import("@/lib/sections/remote");
    const { shop } = await (await import("@/lib/business-scope")).getBusinessScope();
    assert.ok(shop);
    const folder = await prisma.section.create({ data: { name: "Local Match", code: "LMA" } });
    const total = await prisma.section.count();
    const api = { getShopSections: async () => [{ shop_section_id: 3001, title: "Local Match" }] };
    await refreshShopSections("owner", shop, api);
    const good = await refreshShopSections("owner", shop, api);
    assert.equal(good.sections.length, 1);
    assert.equal(await prisma.section.count(), total);
    assert.equal((await prisma.section.findFirstOrThrow({ where: { code: "LMA" } })).etsySectionId, null);
    assert.equal(await readSectionSnapshot("owner", "other-shop"), null);
    const { mapDesignFolder } = await import("@/lib/sections/shop-binding");
    await assert.rejects(mapDesignFolder("other-shop", folder.id, "3001", false));
    await assert.rejects(mapDesignFolder(shop.id, folder.id, "3002", false));
    await mapDesignFolder(shop.id, folder.id, "3001", false);
    assert.equal((await prisma.section.findUniqueOrThrow({ where: { id: folder.id } })).etsySectionId, "3001");
    await mapDesignFolder(shop.id, folder.id, "3001", true);
    assert.equal((await prisma.section.findUniqueOrThrow({ where: { id: folder.id } })).etsySectionId, null);
    await assert.rejects(refreshShopSections("owner", shop, {
      getShopSections: async () => [{ shop_section_id: 3001, shop_id: 77, title: "Local Match" }],
    }));
    await assert.rejects(refreshShopSections("owner", shop, { getShopSections: async () => { throw new Error("offline"); } }));
    await assert.rejects(refreshShopSections("owner", shop, { getShopSections: async () => [...await api.getShopSections(), ...await api.getShopSections()] }));
    assert.deepEqual(await readSectionSnapshot("owner", shop.id), good);
    await refreshShopSections("owner", shop, { getShopSections: async () => [] });
    assert.deepEqual((await readSectionSnapshot("owner", shop.id))?.sections, []);
  });
});

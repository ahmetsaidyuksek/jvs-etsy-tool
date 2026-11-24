// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/inbox/model.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { SEASON_MIN_LISTINGS, ageInDays, buildInbox, inboxTaskTotal, mockupLinkForSkus, type InboxData } from "./model";

const clean = (): InboxData => ({
  orders: { unprintedItems: 0, unprintedOrders: 0, shipOverdue: 0, shipSoon: 0 },
  seasons: { prep: [] },
  stock: { lowItems: 0 },
  listings: { readinessErrors: 0, neverSent: 0, dirty: 0, pushErrors: 0 },
  seo: { lowScore: 0 },
  reviews: { lowUnseen: 0 },
  mockups: { skusWithoutListings: [], skusWithoutMockups: 0, profilesMissingColors: [] },
  connections: { etsyConnected: true, etsyTokenAgeDays: 1, driveConnected: true, driveRootFolder: true, cronSecretOk: true },
  health: { syncPending: 0, syncKindsWithIssues: 0, syncErrorKinds: 0 },
});

describe("buildInbox", () => {
  test("her sey yolundaysa bos", () => {
    const cats = buildInbox(clean());
    assert.deepEqual(cats, []);
    assert.equal(inboxTaskTotal(cats), 0);
  });

  test("siparisler: basilmamis kalem + siparis sayisi, derin baglanti", () => {
    const d = clean();
    d.orders = { unprintedItems: 5, unprintedOrders: 3, shipOverdue: 0, shipSoon: 0 };
    const [cat] = buildInbox(d);
    assert.equal(cat.id, "orders");
    assert.equal(cat.tasks[0].count, 5);
    assert.equal(cat.tasks[0].vars.orders, 3);
    assert.equal(cat.tasks[0].href, "/satislar?view=siparis&print=unprinted");
  });

  test("kategori sirasi sabit, bos kategoriler atlanir, ilan gorevleri oncelik sirasinda", () => {
    const d = clean();
    d.health = { syncPending: 4, syncKindsWithIssues: 2, syncErrorKinds: 0 };
    d.listings = { readinessErrors: 2, neverSent: 7, dirty: 1, pushErrors: 3 };
    d.orders.unprintedItems = 1;
    const cats = buildInbox(d);
    assert.deepEqual(cats.map((c) => c.id), ["orders", "listings", "health"]);
    assert.deepEqual(cats[1].tasks.map((t) => t.taskKey), ["listingsError", "listingsReadiness", "listingsNeverSent", "listingsDirty"]);
    assert.equal(cats[1].tasks[1].href, "/listings?origin=app&ready=errors");
    assert.equal(cats[2].tasks[0].vars.kinds, 2);
    assert.equal(inboxTaskTotal(cats), 6);
  });

  test("kargo tarihi: gecikmis ve yakin siparisler siparis kategorisinde en ustte, baski merkezine baglanir", () => {
    const d = clean();
    d.orders = { unprintedItems: 4, unprintedOrders: 2, shipOverdue: 2, shipSoon: 1 };
    const [cat] = buildInbox(d);
    assert.equal(cat.id, "orders");
    assert.deepEqual(cat.tasks.map((t) => t.taskKey), ["shipOverdue", "shipSoon", "ordersUnprinted"]);
    assert.equal(cat.tasks[0].count, 2);
    assert.equal(cat.tasks[0].href, "/satislar/baski");
    assert.equal(cat.tasks[1].href, "/satislar/baski");
    const none = clean();
    assert.deepEqual(buildInbox(none), []);
  });

  test("sezon: hazirlik penceresinde ve ilan sayisi esigin altindaysa gorev; esik ve ustu sessiz", () => {
    const d = clean();
    d.seasons.prep = [
      { key: "halloween", daysLeft: 40, listingCount: SEASON_MIN_LISTINGS - 1 },
      { key: "christmas", daysLeft: 20, listingCount: SEASON_MIN_LISTINGS },
      { key: "thanksgiving", daysLeft: 2, listingCount: 0 },
    ];
    const cats = buildInbox(d);
    assert.deepEqual(cats.map((c) => c.id), ["seasons"]);
    const tasks = cats[0].tasks;
    assert.deepEqual(tasks.map((t) => t.id), ["seasonPrep:halloween", "seasonPrep:thanksgiving"]);
    assert.equal(tasks[0].count, SEASON_MIN_LISTINGS - 1);
    assert.equal(tasks[0].vars.seasonKey, "halloween");
    assert.equal(tasks[0].vars.days, 40);
    assert.equal(tasks[0].vars.min, SEASON_MIN_LISTINGS);
    assert.equal(tasks[0].href, "/bolumler/takvim");
  });

  test("SEO: puani dusuk uygulama ilanlari SEO kategorisinde ve performans sayfasina baglanir", () => {
    const d = clean();
    d.seo = { lowScore: 4 };
    const cats = buildInbox(d);
    assert.equal(cats[0].id, "seo");
    assert.equal(cats[0].tasks[0].taskKey, "seoLow");
    assert.equal(cats[0].tasks[0].count, 4);
    assert.equal(cats[0].tasks[0].href, "/satislar/performans?seo=low");
  });

  test("mockup: profil basina gorev, renk listesi kisaltilir; SKU baglantisi tek bolumde on secim", () => {
    const d = clean();
    d.mockups.profilesMissingColors = [
      { id: "p1", name: "Comfort", colors: ["A", "B", "C", "D", "E", "F"] },
      { id: "p2", name: "Bos", colors: [] },
    ];
    d.mockups.skusWithoutListings = [
      { id: "s1", sectionId: "x" },
      { id: "s2", sectionId: "x" },
    ];
    const [cat] = buildInbox(d);
    assert.equal(cat.id, "mockups");
    assert.equal(cat.tasks.length, 2);
    assert.equal(cat.tasks[0].href, "/yeni-urun?step=mockup&section=x&skus=s1%2Cs2");
    assert.equal(cat.tasks[1].id, "profileColors:p1");
    assert.equal(cat.tasks[1].vars.colors, "A, B, C, D +2");
    assert.equal(cat.tasks[1].href, "/profiles/p1#bos-mockup");
  });

  test("mockupLinkForSkus: birden cok bolumde genel sayfa", () => {
    assert.equal(
      mockupLinkForSkus([
        { id: "a", sectionId: "x" },
        { id: "b", sectionId: "y" },
      ]),
      "/yeni-urun?step=mockup",
    );
    assert.equal(mockupLinkForSkus([]), "/yeni-urun?step=mockup");
  });

  test("baglantilar: Etsy yok, Drive kok yok, cron sirri yok; jeton eskiyse uyari", () => {
    const d = clean();
    d.connections = { etsyConnected: false, etsyTokenAgeDays: null, driveConnected: true, driveRootFolder: false, cronSecretOk: false };
    const [cat] = buildInbox(d);
    assert.deepEqual(cat.tasks.map((t) => t.taskKey), ["etsyDisconnected", "driveNoRoot", "cronSecretMissing"]);

    const e = clean();
    e.connections.etsyTokenAgeDays = 80;
    assert.deepEqual(buildInbox(e)[0].tasks.map((t) => t.taskKey), ["etsyTokenStale"]);
    e.connections.etsyTokenAgeDays = 74;
    assert.deepEqual(buildInbox(e), []);
  });

  test("Drive bagli degilse kok klasor ayrica uyarilmaz", () => {
    const d = clean();
    d.connections.driveConnected = false;
    d.connections.driveRootFolder = false;
    assert.deepEqual(buildInbox(d)[0].tasks.map((t) => t.taskKey), ["driveDisconnected"]);
  });
});

describe("ageInDays", () => {
  test("gun hesabi", () => {
    const now = new Date("2026-11-23T12:00:00Z");
    assert.equal(ageInDays(new Date("2026-11-20T12:00:00Z"), now), 3);
    assert.equal(ageInDays(null, now), null);
    assert.equal(ageInDays(new Date("2026-11-24T12:00:00Z"), now), 0);
  });

  test("dusuk stok Stok kategorisinde ve stok sayfasina baglanir", () => {
    const d = clean();
    d.stock.lowItems = 4;
    const cats = buildInbox(d);
    assert.deepEqual(cats.map((c) => c.id), ["stock"]);
    assert.equal(cats[0].tasks[0].taskKey, "stockLow");
    assert.equal(cats[0].tasks[0].href, "/satislar/stok");
    assert.equal(cats[0].tasks[0].count, 4);
  });
});

describe("buildInbox: dusuk puanli yorumlar", () => {
  test("gorulmemis dusuk yorum gorevi yorum sayfasina suzgecli baglanir; yoksa gorev yok", () => {
    const d = clean();
    assert.deepEqual(buildInbox(d), []);
    d.reviews = { lowUnseen: 2 };
    const [cat] = buildInbox(d);
    assert.equal(cat.id, "reviews");
    assert.equal(cat.tasks[0].taskKey, "reviewsLow");
    assert.equal(cat.tasks[0].count, 2);
    assert.equal(cat.tasks[0].href, "/satislar/yorumlar?rating=low&unseen=1&period=30");
  });
});

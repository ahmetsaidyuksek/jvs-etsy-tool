// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/niche/service.test.ts
// Gecici SQLite; Etsy'ye cikilmaz (sahte arama istemcisi).
import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { ActiveSearchQuery } from "@/lib/etsy";
import type { EtsyActiveListing, EtsyActiveListingsPage } from "@/lib/etsy/types";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

type Db = typeof import("@/lib/db").prisma;
type Svc = typeof import("./service");
let scratch: ScratchDb;
let prisma: Db;
let svc: Svc;

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  ({ prisma } = await import("@/lib/db"));
  svc = await import("./service");
});
after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});
beforeEach(async () => {
  for (const t of ["NicheSearch", "NicheIdea", "ListingImage", "ListingVariation", "Listing"]) await scratch.client.execute(`DELETE FROM "${t}"`);
});

const NOW = new Date("2026-11-29T12:00:00Z");
const ts = (daysAgo: number) => Math.floor(NOW.getTime() / 1000) - daysAgo * 86_400;

function fakeApi(total: number) {
  const calls: ActiveSearchQuery[] = [];
  const mk = (i: number): EtsyActiveListing => ({
    listing_id: i,
    shop_id: i,
    title: `Teacher Valentine Shirt ${i}`,
    tags: ["teacher valentine", "teacher gift"],
    price: { amount: 2400 + i, divisor: 100, currency_code: "USD" },
    num_favorers: 300 - i,
    original_creation_timestamp: ts(i),
    url: `https://www.etsy.com/listing/${i}/x?ref=y`,
  });
  return {
    calls,
    api: {
      async searchActiveListings(q: ActiveSearchQuery): Promise<EtsyActiveListingsPage> {
        calls.push(q);
        const start = q.offset ?? 0;
        const n = Math.max(0, Math.min(100, total - start));
        return { count: total, results: Array.from({ length: n }, (_, k) => mk(start + k + 1)) };
      },
    },
  };
}

describe("searchNiche", () => {
  test("3 GET (alaka 2 sayfa + en yeniler), sonuc kaydedilir; 6 saat icinde onbellekten doner; yenile yeniden arar", async () => {
    const f = fakeApi(500);
    const r = await svc.searchNiche("Teacher Valentine", { appendShirt: true }, { api: f.api, now: NOW });
    assert.equal(r.keyword, "teacher valentine shirt");
    assert.equal(r.fromCache, false);
    assert.equal(f.calls.length, 3);
    assert.deepEqual(f.calls.map((c) => [c.sortOn, c.offset]), [["score", 0], ["score", 100], ["created", 0]]);
    assert.equal(r.metrics.total, 500);
    assert.equal(r.metrics.sampleSize, 200);
    assert.equal(r.top.length, 24);
    assert.equal(r.top[0].url, "https://www.etsy.com/listing/1/x");
    assert.equal(r.suggestedSeason, "valentines");
    assert.equal(await prisma.nicheSearch.count(), 1);

    const again = await svc.searchNiche("teacher valentine shirt", { appendShirt: true }, { api: f.api, now: new Date(NOW.getTime() + 3_600_000) });
    assert.equal(again.fromCache, true);
    assert.equal(f.calls.length, 3);

    const fresh = await svc.searchNiche("teacher valentine shirt", { appendShirt: true, refresh: true }, { api: f.api, now: new Date(NOW.getTime() + 3_600_000) });
    assert.equal(fresh.fromCache, false);
    assert.equal(f.calls.length, 6);
    assert.equal(fresh.previous, null, "20 saatten yeni arama kiyas icin kullanilmaz");
  });

  test("az sonucta ikinci sayfa istenmez; fiyat filtresi ayri onbellek anahtari; onceki aramayla kiyas", async () => {
    const f = fakeApi(60);
    const r1 = await svc.searchNiche("rare niche", { appendShirt: false, minPrice: 20, maxPrice: 30 }, { api: f.api, now: NOW });
    assert.equal(f.calls.length, 2);
    assert.equal(f.calls[0].minPrice, 20);
    assert.equal(r1.cacheKey, "rare niche [$20-30]");
    assert.equal(r1.keyword, "rare niche");
    const later = new Date(NOW.getTime() + 2 * 86_400_000);
    const r2 = await svc.searchNiche("rare niche", { appendShirt: false, minPrice: 20, maxPrice: 30 }, { api: fakeApi(90).api, now: later });
    assert.equal(r2.previous?.total, 60);
    assert.equal(r2.metrics.total, 90);
    const recent = await svc.listRecentSearches();
    assert.equal(recent.length, 1);
    assert.equal(recent[0].runs, 2);
    assert.equal(recent[0].firstTotal, 60);
    assert.equal(recent[0].total, 90);
  });

  test("bos ifade hata; kendi ilan kapsami baslik/etiketten bulunur", async () => {
    await assert.rejects(svc.searchNiche(" ! ", { appendShirt: false }, { api: fakeApi(1).api, now: NOW }), (e: unknown) => e instanceof svc.NicheError && e.key === "niche.err.empty");
    await prisma.listing.create({ data: { title: "Retro Teachers Valentine Tee", description: "", price: 2000, tags: JSON.stringify(["teacher gift"]) } });
    await prisma.listing.create({ data: { title: "Nurse Shirt", description: "", price: 2000, tags: JSON.stringify(["valentine"]) } });
    const r = await svc.searchNiche("teacher valentine", { appendShirt: true }, { api: fakeApi(10).api, now: NOW });
    assert.equal(r.coverage.count, 1);
    assert.equal(r.coverage.listings[0].title, "Retro Teachers Valentine Tee");
  });
});

describe("takip listesi", () => {
  test("ekle (normalize, tekil), guncelle, listele (son puan + kapsam), sezon sayilari, sil", async () => {
    await svc.searchNiche("boy mom", { appendShirt: true }, { api: fakeApi(300).api, now: NOW });
    const a = await svc.upsertIdea({ keyword: " Boy Mom Shirt ", seasonKey: "mothersDay", status: "idea", priority: 1, notes: "pastel" });
    assert.equal(a.keyword, "boy mom shirt");
    const again = await svc.upsertIdea({ keyword: "boy mom shirt", seasonKey: "mothersDay", status: "designing", priority: 9, notes: "x" });
    assert.equal(again.id, a.id);
    assert.equal(again.priority, 3);
    await svc.upsertIdea({ keyword: "girl dad shirt", seasonKey: "fathersDay", status: "listed", priority: 2, notes: "" });
    const rows = await svc.listIdeas();
    assert.equal(rows.length, 2);
    const boy = rows.find((r) => r.keyword === "boy mom shirt")!;
    assert.ok(boy.lastScore !== null && boy.lastTotal === 300);
    assert.equal(rows.find((r) => r.keyword === "girl dad shirt")!.lastScore, null);
    const counts = await svc.ideaCountsBySeason();
    assert.equal(counts.get("mothersDay")?.designing, 1);
    assert.equal(counts.get("fathersDay")?.listed, 1);
    const upd = await svc.updateIdea(a.id, { status: "listed", notes: "done" });
    assert.equal(upd?.status, "listed");
    assert.equal((await svc.ideaStatusByKeyword()).get("boy mom shirt"), "listed");
    const r = await svc.searchNiche("boy mom", { appendShirt: true }, { api: fakeApi(300).api, now: NOW });
    assert.equal(r.idea?.status, "listed");
    assert.deepEqual(await svc.deleteIdea(a.id), { keyword: "boy mom shirt" });
    assert.equal(await svc.deleteIdea(a.id), null);
  });

  test("Fikirlere ekle: yoksa Fikir olarak ekler; varsa durum/oncelik/notu korur, bos sezonu doldurur; prompt sonrasi Tasarlaniyor", async () => {
    const a = await svc.addIdea(" Retro Teacher Shirt ", null);
    assert.equal(a.created, true);
    assert.equal(a.idea.keyword, "retro teacher shirt");
    assert.equal(a.idea.status, "idea");
    await svc.updateIdea(a.idea.id, { status: "listed", notes: "tutuldu" });
    const b = await svc.addIdea("retro teacher shirt", "backToSchool");
    assert.equal(b.created, false);
    assert.equal(b.idea.status, "listed");
    assert.equal(b.idea.notes, "tutuldu");
    assert.equal(b.idea.seasonKey, "backToSchool");
    const c = await svc.addIdea("dog mom shirt", "mothersDay");
    assert.equal(await svc.markIdeasDesigning([a.idea.id, c.idea.id]), 1, "yalnizca Fikir durumundakiler");
    const lite = await svc.listIdeasLite();
    assert.equal(lite.find((i) => i.id === c.idea.id)!.status, "designing");
    assert.equal(lite.find((i) => i.id === c.idea.id)!.promptCount, 0);
    await assert.rejects(svc.addIdea("x", null));
  });
});

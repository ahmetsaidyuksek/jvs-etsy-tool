// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/activity/service.test.ts
// Gecici SQLite veritabani; gercek dev.db'ye ya da Turso'ya dokunmaz.
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope, businessBeforeEach as beforeEach } from "../../test-support/business-test";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { after, before, describe } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

type Db = typeof import("@/lib/db").prisma;
let scratch: ScratchDb;
let prisma: Db;
let log: typeof import("./log");
let svc: typeof import("./service");
let search: typeof import("../search/service");

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  ({ prisma } = await import("@/lib/db"));
  log = await import("./log");
  svc = await import("./service");
  search = await import("../search/service");
});

after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});

beforeEach(async () => {
  for (const t of ["ActivityLog", "Listing", "Sku", "Section", "ListingProfile"]) await scratch.client.execute(`DELETE FROM "${t}"`);
});

describe("logActivity", () => {
  test("satir yazar, gizli anahtarlari saklamaz", async () => {
    await log.logActivity({ action: "etsy.push", entityType: "listing", entityId: "x", label: "Gönderildi", details: { count: 1, accessToken: "SECRET" } });
    const rows = await prisma.activityLog.findMany();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].level, "info");
    assert.ok(!rows[0].details.includes("SECRET"));
    assert.deepEqual(JSON.parse(rows[0].details), { count: 1 });
  });
  test("asla atmaz (gecersiz seviye, tablo yok)", async () => {
    await log.logActivity({ action: "a.b", entityType: "x", label: "y", level: "bozuk" as never });
    assert.equal((await prisma.activityLog.findMany())[0].level, "info");
    const realCreate = prisma.activityLog.create;
    const orig = console.error;
    console.error = () => undefined;
    try {
      (prisma.activityLog as unknown as { create: unknown }).create = () => Promise.reject(new Error("db down"));
      await assert.doesNotReject(log.logActivity({ action: "a.b", entityType: "x", label: "y" }));
    } finally {
      (prisma.activityLog as unknown as { create: unknown }).create = realCreate;
      console.error = orig;
    }
  });
});

describe("listActivity / purgeOldActivity", () => {
  test("filtre, sayfalama ve varlik baglantisi (yalniz hala var olan)", async (ctx) => {
    const nextHeaders = createRequire(__filename)("next/headers");
    ctx.mock.method(nextHeaders, "cookies", async () => new Map());
    const section = await prisma.section.create({ data: { name: "Halloween", code: "HAL" } });
    await log.logActivity({ action: "edit.sku_move", entityType: "section", entityId: section.id, label: "Bolum duzenlendi" });
    await log.logActivity({ action: "edit.sku_move", entityType: "section", entityId: "silinmis", label: "Silinmis bolum" });
    await log.logActivity({ action: "trash.delete", entityType: "trash", entityId: "t1", label: "Silindi: Halloween" });
    const all = await svc.listActivity({ category: null, q: "", page: 1 });
    assert.equal(all.total, 3);
    assert.equal(all.rows.find((r) => r.label === "Bolum duzenlendi")?.href, `/sections/${section.id}`);
    assert.equal(all.rows.find((r) => r.label === "Silinmis bolum")?.href, null);
    assert.equal(all.rows.find((r) => r.action === "trash.delete")?.href, null);
    const del = await svc.listActivity({ category: "delete", q: "", page: 1 });
    assert.deepEqual(del.rows.map((r) => r.action), ["trash.delete"]);
    const q = await svc.listActivity({ category: null, q: "Halloween", page: 1 });
    assert.equal(q.total, 1);
    const far = await svc.listActivity({ category: null, q: "", page: 99 });
    assert.equal(far.page, 1);
  });
  test("90 gunden eski satirlar silinir, yenisi kalir", async () => {
    const now = new Date("2026-11-19T12:00:00Z");
    await prisma.activityLog.create({ data: { action: "a.b", entityType: "x", label: "eski", createdAt: new Date("2026-08-20T12:00:00Z") } });
    await prisma.activityLog.create({ data: { action: "a.b", entityType: "x", label: "sinirda", createdAt: new Date("2026-08-22T12:00:00Z") } });
    await prisma.activityLog.create({ data: { action: "a.b", entityType: "x", label: "yeni", createdAt: now } });
    assert.equal(await svc.purgeOldActivity(now), 1);
    assert.deepEqual((await prisma.activityLog.findMany({ orderBy: { label: "asc" } })).map((r) => r.label), ["sinirda", "yeni"]);
  });
});

describe("searchAll", () => {
  test("SKU, ilan, bolum, profil + Turkce duyarsiz", async () => {
    const section = await prisma.section.create({ data: { name: "Cadılar Bayramı", code: "CAD" } });
    const sku = await prisma.sku.create({ data: { sectionId: section.id, number: 1, code: "CAD-0001", displayName: "CAD-0001", notes: "Şirin yarasa" } });
    const listing = await prisma.listing.create({ data: { title: "Bat Shirt", description: "d", price: 100, sku: "CAD-0001-CC", etsyListingId: "99887766", skuId: sku.id, sectionId: section.id } });
    const profile = await prisma.listingProfile.create({ data: { name: "Comfort Colors", description: "d", price: 100 } });
    const ids = async (q: string) => (await search.searchAll(q)).map((h) => h.id);
    assert.ok((await ids("cadilar")).includes(`section:${section.id}`));
    assert.ok((await ids("sirin")).includes(`sku:${sku.id}`));
    assert.ok((await ids("998877")).includes(`listing:${listing.id}`));
    assert.ok((await ids("comfort")).includes(`profile:${profile.id}`));
    assert.ok((await ids("Activity log")).includes("page:/activity"));
    assert.deepEqual(await search.searchAll("c"), []);
    const hit = (await search.searchAll("cad-0001")).find((h) => h.id === `sku:${sku.id}`);
    assert.equal(hit?.href, `/sections/${section.id}/sku/${sku.id}`);
  });
});

// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/copy/service.test.ts
// Gecici SQLite veritabani; Drive/Etsy'ye hic cikilmaz (Drive bagli degil yolu test edilir).
import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

type Db = typeof import("@/lib/db").prisma;
let scratch: ScratchDb;
let prisma: Db;
let copyProfile: typeof import("@/lib/profile-media/copy-profile").copyProfile;
let listingCopy: typeof import("@/lib/repositories/listing-copy");
let applyBoxesToMockups: typeof import("@/lib/profile-media/service").applyBoxesToMockups;
let libraryTagsForListings: typeof import("@/lib/tags/service").libraryTagsForListings;
let setSectionTags: typeof import("@/lib/tags/service").setSectionTags;
let createDrafts: typeof import("@/lib/mockup/create-drafts").createDrafts;

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  ({ prisma } = await import("@/lib/db"));
  ({ copyProfile } = await import("@/lib/profile-media/copy-profile"));
  listingCopy = await import("@/lib/repositories/listing-copy");
  ({ applyBoxesToMockups } = await import("@/lib/profile-media/service"));
  ({ libraryTagsForListings, setSectionTags } = await import("@/lib/tags/service"));
  ({ createDrafts } = await import("@/lib/mockup/create-drafts"));
});

after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});

const TABLES = ["ListingVariation", "ListingImage", "Listing", "BlankMockup", "ProfileMedia", "GeneratedMockup", "SkuFile", "SkuDesign", "Sku", "Section", "ListingProfile"];

beforeEach(async () => {
  for (const t of TABLES) await scratch.client.execute(`DELETE FROM "${t}"`);
});

const BOX = { id: "b1", role: "front", x: 0.2, y: 0.2, w: 0.3, h: 0.3, alignH: "center", alignV: "top", rotation: 10, shading: 0.5 };

async function seed() {
  const secA = await prisma.section.create({ data: { name: "Halloween", code: "HAL", tags: JSON.stringify(["halloween", "spooky"]) } });
  const secB = await prisma.section.create({ data: { name: "Christmas", code: "CHR", tags: JSON.stringify(["christmas"]) } });
  const p1 = await prisma.listingProfile.create({
    data: { name: "Comfort Colors Tee", description: "d", price: 2500, tags: JSON.stringify(["gift", "SPOOKY".toLowerCase(), "tee"]), isActive: false, notes: "n" },
  });
  const p2 = await prisma.listingProfile.create({ data: { name: "Hoodie", description: "d2", price: 4000, tags: JSON.stringify(["hoodie"]) } });
  const skuA = await prisma.sku.create({ data: { sectionId: secA.id, number: 1, code: "HAL-0001", displayName: "HAL-0001", status: "ready" } });
  const skuB = await prisma.sku.create({ data: { sectionId: secB.id, number: 1, code: "CHR-0001", displayName: "CHR-0001", status: "ready" } });
  for (const sku of [skuA, skuB]) await prisma.skuDesign.create({ data: { skuId: sku.id, number: 1 } });
  return { secA, secB, p1, p2, skuA, skuB };
}

async function seedListing(s: Awaited<ReturnType<typeof seed>>) {
  return prisma.listing.create({
    data: {
      title: "HAL-0001",
      description: "desc",
      price: 2500,
      sku: "HAL-0001-CCT",
      tags: JSON.stringify(["gift", "tee"]),
      profileId: s.p1.id,
      skuId: s.skuA.id,
      sectionId: s.secA.id,
      syncStatus: "synced",
      etsyListingId: "123456",
      adsEnabled: true,
      images: {
        create: [
          { url: "/api/drive/thumbnail/listing-image/old1", driveFileId: "drv1", source: "mockup", rank: 1 },
          { url: "https://example.com/a.jpg", rank: 2 },
        ],
      },
      variations: { create: [{ propertyName: "Size", value: "S", price: 100, position: 0 }, { propertyName: "Color", value: "Black", position: 1 }] },
    },
  });
}

describe("copyProfile", () => {
  test("tum alanlar kopyalanir, ad (kopya), aktiflik ayni, ilan kopyalanmaz; ikinci kopya (kopya 2)", async () => {
    const s = await seed();
    await seedListing(s);
    const a = await copyProfile(s.p1.id, { withMedia: false });
    assert.ok(a);
    assert.equal(a.name, "Comfort Colors Tee (kopya)");
    assert.equal(a.isActive, false);
    const row = await prisma.listingProfile.findUniqueOrThrow({ where: { id: a.id } });
    assert.equal(row.price, 2500);
    assert.equal(row.tags, s.p1.tags);
    assert.equal(row.notes, "n");
    assert.equal(row.driveFolderId, null);
    assert.equal(await prisma.listing.count({ where: { profileId: a.id } }), 0);
    const b = await copyProfile(s.p1.id, { withMedia: false });
    assert.equal(b?.name, "Comfort Colors Tee (kopya 2)");
    assert.equal(await copyProfile("missing", { withMedia: true }), null);
  });

  test("medya ister ama Drive bagli degil: profil olusur, medya satiri kopyalanmaz, uyari doner", async () => {
    const s = await seed();
    await prisma.blankMockup.create({
      data: { profileId: s.p1.id, colorValue: "Black", viewLabel: "Ön", rank: 1, fileName: "b.png", mimeType: "image/png", sizeBytes: 5, driveFileId: "drv-b", status: "uploaded", printAreas: JSON.stringify([BOX]) },
    });
    const r = await copyProfile(s.p1.id, { withMedia: true });
    assert.ok(r);
    assert.equal(r.copiedMockups, 0);
    assert.ok(r.warnings.some((w) => /Drive bağlı değil/.test(w)));
    assert.equal(await prisma.blankMockup.count({ where: { profileId: r.id } }), 0);
  });
});

describe("copyListingToTarget", () => {
  test("ayni SKU + baska profil: gorseller yeni kimlikle kopyalanir, taslak/yerel, etiketler eklenir, SKU benzersiz", async () => {
    const s = await seed();
    const src = await seedListing(s);
    const res = await listingCopy.copyListingToTarget(src.id, { skuId: s.skuA.id, profileId: s.p2.id });
    assert.equal(res.sku, "HAL-0001-HOO");
    assert.equal(res.imagesCopied, 2);
    const copy = await prisma.listing.findUniqueOrThrow({ where: { id: res.id }, include: { images: true, variations: true } });
    assert.equal(copy.origin, "app");
    assert.equal(copy.state, "draft");
    assert.equal(copy.syncStatus, "local");
    assert.equal(copy.etsyListingId, null);
    assert.equal(copy.adsEnabled, false);
    assert.equal(copy.profileId, s.p2.id);
    assert.equal(copy.skuId, s.skuA.id);
    assert.equal(copy.sectionId, s.secA.id);
    assert.deepEqual(JSON.parse(copy.tags), ["gift", "tee", "halloween", "spooky", "hoodie"]);
    assert.equal(copy.variations.length, 2);
    const drive = copy.images.find((i) => i.driveFileId === "drv1");
    assert.ok(drive);
    assert.notEqual(drive.id, undefined);
    assert.ok(drive.url.includes(drive.id));
    assert.ok(!drive.url.includes("old1"));
    // Kaynak degismez
    const still = await prisma.listing.findUniqueOrThrow({ where: { id: src.id } });
    assert.equal(still.etsyListingId, "123456");
  });

  test("ayni SKU x profil cifti engellenir; farkli SKU'da gorsel kopyalanmaz, baslik yeni koda doner, SKU kurali", async () => {
    const s = await seed();
    const src = await seedListing(s);
    await assert.rejects(listingCopy.copyListingToTarget(src.id, { skuId: s.skuA.id, profileId: s.p1.id }), /zaten bir ilan/);
    const res = await listingCopy.copyListingToTarget(src.id, { skuId: s.skuB.id, profileId: s.p1.id });
    assert.equal(res.imagesCopied, 0);
    assert.equal(res.sku, "CHR-0001-CCT");
    const copy = await prisma.listing.findUniqueOrThrow({ where: { id: res.id }, include: { images: true } });
    assert.equal(copy.title, "CHR-0001");
    assert.equal(copy.images.length, 0);
    assert.equal(copy.sectionId, s.secB.id);
    assert.deepEqual(JSON.parse(copy.tags), ["gift", "tee", "christmas", "spooky"]);
    // Ayni hedefe ikinci kopya engellenir
    await assert.rejects(listingCopy.copyListingToTarget(src.id, { skuId: s.skuB.id, profileId: s.p1.id }), /zaten bir ilan/);
  });

  test("ilan SKU'su cakisirsa -2 eklenir", async () => {
    const s = await seed();
    const src = await seedListing(s);
    await prisma.listing.create({ data: { title: "x", description: "d", price: 100, sku: "HAL-0001-HOO" } });
    const res = await listingCopy.copyListingToTarget(src.id, { skuId: s.skuA.id, profileId: s.p2.id });
    assert.equal(res.sku, "HAL-0001-HOO-2");
  });

  test("ice aktarilan ilan kaynak olabilir; kopya app + yerel taslak olur", async () => {
    const s = await seed();
    const imp = await prisma.listing.create({
      data: { title: "Imported", description: "d", price: 1000, origin: "imported", etsyListingId: "999", syncStatus: "synced", state: "active", tags: JSON.stringify(["old"]) },
    });
    const res = await listingCopy.copyListingToTarget(imp.id, { skuId: s.skuA.id, profileId: s.p1.id });
    const copy = await prisma.listing.findUniqueOrThrow({ where: { id: res.id } });
    assert.equal(copy.origin, "app");
    assert.equal(copy.etsyListingId, null);
    assert.equal(copy.state, "draft");
    assert.equal(copy.syncStatus, "local");
    assert.equal(copy.title, "Imported");
  });

  test("loadCopyTargets: dolu ciftler listelenir", async () => {
    const s = await seed();
    const src = await seedListing(s);
    const t = await listingCopy.loadCopyTargets(src.id);
    assert.ok(t);
    assert.deepEqual(t.takenPairs, [`${s.skuA.id}|${s.p1.id}`]);
    assert.equal(t.skus.length, 2);
    assert.equal(await listingCopy.loadCopyTargets("missing"), null);
  });
});

describe("applyBoxesToMockups", () => {
  async function mockup(profileId: string, color: string, areas: unknown[]) {
    return prisma.blankMockup.create({
      data: { profileId, colorValue: color, viewLabel: "Ön", rank: 1, fileName: `${color}.png`, mimeType: "image/png", sizeBytes: 1, status: "uploaded", printAreas: JSON.stringify(areas) },
    });
  }

  test("hedef kutular degistirilir; baska profilin mockup'i ve kaynak etkilenmez", async () => {
    const s = await seed();
    const src = await mockup(s.p1.id, "Black", [BOX]);
    const t1 = await mockup(s.p1.id, "White", [{ ...BOX, id: "old", role: "back" }]);
    const other = await mockup(s.p2.id, "Black", []);
    const res = await applyBoxesToMockups(src.id, [BOX as never], [t1.id, other.id, src.id]);
    assert.equal(res.updated, 1);
    const after1 = JSON.parse((await prisma.blankMockup.findUniqueOrThrow({ where: { id: t1.id } })).printAreas);
    assert.equal(after1.length, 1);
    assert.equal(after1[0].role, "front");
    assert.equal(after1[0].rotation, 10);
    assert.equal(after1[0].shading, 0.5);
    assert.notEqual(after1[0].id, "b1");
    assert.equal((await prisma.blankMockup.findUniqueOrThrow({ where: { id: other.id } })).printAreas, "[]");
    await assert.rejects(applyBoxesToMockups(src.id, [], [other.id]), /Geçerli hedef/);
  });
});

describe("etiket kutuphanesi", () => {
  test("libraryTagsForListings: bolum once, profil sonra, tekrarsiz", async () => {
    const s = await seed();
    const src = await seedListing(s);
    const orphan = await prisma.listing.create({ data: { title: "o", description: "d", price: 100 } });
    const map = await libraryTagsForListings([src.id, orphan.id]);
    assert.deepEqual(map.get(src.id), ["halloween", "spooky", "gift", "tee"]);
    assert.deepEqual(map.get(orphan.id), []);
  });

  test("setSectionTags: dogrular ve kaydeder", async () => {
    const s = await seed();
    await assert.rejects(setSectionTags(s.secA.id, ["x".repeat(21)]), /20 karakter/);
    await assert.rejects(setSectionTags(s.secA.id, ["a", "A"]), /benzersiz/);
    assert.equal(await setSectionTags(s.secA.id, [" Retro ", "Gift"]), true);
    assert.equal((await prisma.section.findUniqueOrThrow({ where: { id: s.secA.id } })).tags, JSON.stringify(["retro", "gift"]));
    assert.equal(await setSectionTags("missing", []), false);
  });

  test("createDrafts: yeni taslak etiketleri = bolum + profil, tekrarsiz, <= 13", async () => {
    const s = await seed();
    await prisma.listingProfile.update({ where: { id: s.p1.id }, data: { isActive: true } });
    const out = await createDrafts({ skuIds: [s.skuA.id], profileIds: [s.p1.id] });
    assert.equal(out.created, 1, JSON.stringify(out));
    const l = await prisma.listing.findUniqueOrThrow({ where: { id: out.ids[0] } });
    assert.deepEqual(JSON.parse(l.tags), ["halloween", "spooky", "gift", "tee"]);
  });
});

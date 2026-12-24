// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/trash/service.test.ts
// Gecici SQLite veritabani + SAHTE Drive/Etsy portlari (gercek Drive/Etsy'ye hic cikilmaz).
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope, businessBeforeEach as beforeEach } from "../../test-support/business-test";
import assert from "node:assert/strict";
import { after, before, describe } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";
import type { Ports } from "./service";

type Db = typeof import("@/lib/db").prisma;
let scratch: ScratchDb;
let prisma: Db;
let svc: typeof import("./service");
let TABLES: readonly string[];
let DELEGATE: Record<string, string>;

type FakeState = { trashed: string[]; untrashed: string[]; renamed: [string, string][]; etsyState: Record<number, string | null>; etsyRemoved: number[]; connected: boolean };
let fake: FakeState;

function ports(): Ports {
  return {
    drive: {
      connected: async () => fake.connected,
      trash: async (id) => void fake.trashed.push(id),
      untrash: async (id) => void fake.untrashed.push(id),
      rename: async (id, name) => void fake.renamed.push([id, name]),
    },
    etsy: {
      getState: async (id) => (id in fake.etsyState ? fake.etsyState[id] : null),
      remove: async (id) => void fake.etsyRemoved.push(id),
    },
    writesEnabled: true,
    now: () => new Date(),
  };
}

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  ({ prisma } = await import("@/lib/db"));
  svc = await import("./service");
  const model = await import("./model");
  TABLES = model.TABLE_ORDER;
  DELEGATE = model.DELEGATE;
});

after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});

const BLANK_TABLES = ["TrashEntry", "ListingVariation", "ListingImage", "Listing", "ProfileMockupLink", "LibraryMockup", "MockupColor", "BlankMockup", "ProfileMedia", "GeneratedMockup", "SkuFile", "SkuDesign", "Sku", "Section", "ListingProfile"];

async function wipe() {
  for (const t of BLANK_TABLES) await scratch.client.execute(`DELETE FROM "${t}"`);
}

async function seed() {
  const profile = await prisma.listingProfile.create({
    data: { name: "Comfort Colors", description: "d", price: 2500, driveFolderId: "drv-profile" },
  });
  await prisma.profileMedia.create({
    data: { profileId: profile.id, kind: "photo", fileName: "size-chart.png", mimeType: "image/png", sizeBytes: 10, rank: 1, driveFileId: "drv-media-1", status: "uploaded" },
  });
  const blackColor = await prisma.mockupColor.create({ data: { name: "Black", shade: "dark", rank: 1 } });
  const libMockup = await prisma.libraryMockup.create({
    data: { colorId: blackColor.id, viewLabel: "Front", rank: 1, fileName: "blank.png", mimeType: "image/png", sizeBytes: 10, driveFileId: "drv-blank-1", status: "uploaded" },
  });
  await prisma.profileMockupLink.create({ data: { profileId: profile.id, libraryMockupId: libMockup.id, rank: 1 } });
  const section = await prisma.section.create({
    data: { name: "Halloween", code: "HAL", nextSkuNumber: 3, etsySectionId: "9001", origin: "app", etsyCreatedAt: new Date("2026-01-02T03:04:05Z"), driveFolderId: "drv-section" },
  });
  const skuA = await prisma.sku.create({ data: { sectionId: section.id, number: 1, code: "HAL-0001", displayName: "HAL-0001", driveFolderId: "drv-sku-a", status: "ready" } });
  const skuB = await prisma.sku.create({ data: { sectionId: section.id, number: 2, code: "HAL-0002", displayName: "HAL-0002", driveFolderId: null } });
  const designs = [];
  for (const n of [1, 2, 3]) {
    const d = await prisma.skuDesign.create({ data: { skuId: skuA.id, number: n, inkTone: "light" } });
    await prisma.skuFile.create({
      data: { skuId: skuA.id, designId: d.id, role: "front", fileName: `HAL-0001 - ${n}.png`, mimeType: "image/png", sizeBytes: 100, driveFileId: `drv-file-a${n}`, status: "uploaded", contentHash: `h${n}` },
    });
    designs.push(d);
  }
  const dB = await prisma.skuDesign.create({ data: { skuId: skuB.id, number: 1 } });
  await prisma.skuFile.create({ data: { skuId: skuB.id, designId: dB.id, role: "front", fileName: "HAL-0002 - 1.png", mimeType: "image/png", sizeBytes: 50, driveFileId: "drv-file-b1", status: "uploaded" } });
  const gms = [];
  for (const [i, d] of designs.entries()) {
    gms.push(
      await prisma.generatedMockup.create({
        data: { skuId: skuA.id, profileId: profile.id, runId: "run1", designId: d.id, designNumber: i + 1, blankMockupId: "bm", driveFileId: `drv-gm-${i + 1}`, fileName: `HAL-0001 - ${i + 1} - Black - Front.jpg`, sizeBytes: 5, rank: i + 1, status: "uploaded" },
      }),
    );
  }
  const personalization = JSON.stringify([
    { type: "text_input", text: "Personalization", instructions: "", required: false, maxChars: 256, maxFiles: null, options: [] },
    { type: "dropdown", text: "Design", instructions: "", required: true, maxChars: null, maxFiles: null, options: ["Design 1", "Design 2", "Design 3"] },
  ]);
  const l1 = await prisma.listing.create({
    data: {
      title: "App listing A", description: "d", price: 2500, sku: "HAL-0001-CC", origin: "app", etsyListingId: "111", etsyCreatedAt: new Date("2026-02-01T00:00:00Z"),
      syncStatus: "synced", state: "draft", lastSyncedAt: new Date("2026-02-02T00:00:00Z"), skuId: skuA.id, sectionId: section.id, profileId: profile.id, personalization,
      images: { create: gms.map((g, i) => ({ url: `/u/${i}`, rank: i + 1, driveFileId: g.driveFileId, source: "mockup", etsyImageId: `e${i}` })) },
      variations: { create: [{ propertyName: "Size", value: "S", position: 1 }, { propertyName: "Size", value: "M", position: 2 }] },
    },
  });
  const l2 = await prisma.listing.create({
    data: { title: "App listing B", description: "d", price: 2500, sku: "HAL-0002-CC", origin: "app", etsyListingId: "222", etsyCreatedAt: new Date("2026-02-01T00:00:00Z"), syncStatus: "synced", state: "active", skuId: skuB.id, sectionId: section.id },
  });
  const li = await prisma.listing.create({
    data: { title: "Imported listing", description: "d", price: 1000, origin: "imported", etsyListingId: "999", syncStatus: "synced", state: "active", skuId: skuA.id, sectionId: section.id },
  });
  return { profile, section, skuA, skuB, designs, gms, l1, l2, li };
}

/** Tum tablolarin icerigi (kimlige gore sirali). updatedAt hari? tutulur; yalniz `ignoreUpdated` tablolarda atlanir. */
async function dump(ignoreUpdated: string[] = []): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const t of TABLES) {
    const rows = (await (prisma as unknown as Record<string, { findMany: (a: object) => Promise<Record<string, unknown>[]> }>)[DELEGATE[t]].findMany({ orderBy: { id: "asc" } })) as Record<string, unknown>[];
    out[t] = rows.map((r) => {
      const c = { ...r };
      if (ignoreUpdated.includes(t)) delete c.updatedAt;
      return JSON.parse(JSON.stringify(c)) as unknown;
    });
  }
  return out;
}

beforeEach(async () => {
  await wipe();
  fake = { trashed: [], untrashed: [], renamed: [], etsyState: {}, etsyRemoved: [], connected: true };
});

describe("bolum: sil -> cop kutusu -> geri yukle", () => {
  test("ayni satirlar geri gelir; ice aktarilan ilan yeniden baglanir; SKU sayaci degismez", async () => {
    const s = await seed();
    const before = await dump(["Listing"]);

    const preview = await svc.previewDelete({ kind: "section", ids: [s.section.id] });
    assert.equal(preview.counts.skus, 2);
    assert.equal(preview.counts.designs, 4);
    assert.equal(preview.counts.files, 4);
    assert.equal(preview.counts.generatedMockups, 3);
    assert.equal(preview.counts.listings, 2);
    assert.equal(preview.importedListings, 1);
    assert.equal(preview.etsyLinked, 2);
    assert.equal(preview.confirm.required, true);
    assert.equal(preview.confirm.phrase, "Halloween");
    assert.match(preview.warnings.join(" "), /Etsy section will remain/);

    const out = await svc.deleteToTrash({ kind: "section", ids: [s.section.id] }, { deleteEtsyDrafts: false }, ports());
    assert.equal(out.counts.skus, 2);
    assert.deepEqual(fake.etsyRemoved, [], "Etsy'ye dokunulmamali");
    assert.deepEqual(fake.trashed, ["drv-section"], "yalnizca bolum klasoru Drive cop kutusuna");

    assert.equal(await prisma.section.count(), 0);
    assert.equal(await prisma.sku.count(), 0);
    assert.equal(await prisma.skuFile.count(), 0);
    assert.equal(await prisma.generatedMockup.count(), 0);
    assert.equal(await prisma.listingImage.count(), 0);
    assert.equal(await prisma.listingVariation.count(), 0);
    // Ice aktarilan ilan korunur ama baglari kopar
    const imp = await prisma.listing.findUniqueOrThrow({ where: { id: s.li.id } });
    assert.equal(imp.skuId, null);
    assert.equal(imp.sectionId, null);
    assert.equal(await prisma.listing.count(), 1);
    assert.equal(await prisma.trashEntry.count(), 1);
    // Profil ve medyasi bolumle silinmez
    assert.equal(await prisma.listingProfile.count(), 1);

    const restored = await svc.restoreEntry(out.entryId, ports());
    assert.deepEqual(restored.warnings, []);
    assert.deepEqual(fake.untrashed, ["drv-section"]);
    assert.equal(await prisma.trashEntry.count(), 0);

    const after = await dump(["Listing"]);
    assert.deepEqual(after, before, "tum satirlar birebir ayni olmali");
    const imp2 = await prisma.listing.findUniqueOrThrow({ where: { id: s.li.id } });
    assert.equal(imp2.skuId, s.skuA.id);
    assert.equal(imp2.sectionId, s.section.id);
    const sec = await prisma.section.findUniqueOrThrow({ where: { id: s.section.id } });
    assert.equal(sec.nextSkuNumber, 3, "SKU numarasi geri alinmaz / yeniden kullanilmaz");
  });

  test("Etsy taslak silme: draft silinir, aktif ilan yerelde korunur; geri yuklemede taslagi silinen ilan 'hic gonderilmemis' olur", async () => {
    const s = await seed();
    fake.etsyState = { 111: "draft", 222: "active" };
    const out = await svc.deleteToTrash({ kind: "section", ids: [s.section.id] }, { deleteEtsyDrafts: true }, ports());
    assert.deepEqual(fake.etsyRemoved, [111], "yalnizca taslak silinir; aktif ilana dokunulmaz");
    assert.equal(out.etsyDeleted, 1);
    assert.equal(out.skipped.length, 1);
    assert.match(out.skipped[0].reason, /Not a draft/);
    // Aktif ilan yerelde kaldi (baglari kopmus), taslak ilan silindi
    const l2 = await prisma.listing.findUnique({ where: { id: s.l2.id } });
    assert.ok(l2);
    assert.equal(l2.skuId, null);
    assert.equal(l2.etsyListingId, "222");
    assert.equal(await prisma.listing.findUnique({ where: { id: s.l1.id } }), null);

    await svc.restoreEntry(out.entryId, ports());
    const l1 = await prisma.listing.findUniqueOrThrow({ where: { id: s.l1.id }, include: { images: true, variations: true } });
    assert.equal(l1.etsyListingId, null);
    assert.equal(l1.etsyCreatedAt, null);
    assert.equal(l1.syncStatus, "local");
    assert.equal(l1.state, "draft");
    assert.equal(l1.skuId, s.skuA.id);
    assert.ok(l1.images.every((i) => i.etsyImageId === null));
    assert.equal(l1.variations.length, 2);
    // Aktif ilan yeniden baglandi
    const l2b = await prisma.listing.findUniqueOrThrow({ where: { id: s.l2.id } });
    assert.equal(l2b.skuId, s.skuB.id);
    assert.equal(l2b.etsyListingId, "222");
  });

  test("Etsy secenegi kapaliyken geri yuklenen ilan eskisi gibi Etsy'ye bagli kalir", async () => {
    const s = await seed();
    const out = await svc.deleteToTrash({ kind: "listing", ids: [s.l1.id] }, { deleteEtsyDrafts: false }, ports());
    assert.deepEqual(fake.etsyRemoved, []);
    await svc.restoreEntry(out.entryId, ports());
    const l1 = await prisma.listing.findUniqueOrThrow({ where: { id: s.l1.id } });
    assert.equal(l1.etsyListingId, "111");
    assert.equal(l1.syncStatus, "synced");
  });

  test("cakisma: ayni kodlu yeni bolum varsa geri yukleme hata verir ve hicbir sey yazmaz", async () => {
    const s = await seed();
    const out = await svc.deleteToTrash({ kind: "section", ids: [s.section.id] }, { deleteEtsyDrafts: false }, ports());
    await prisma.section.create({ data: { name: "Other", code: "HAL" } });
    await assert.rejects(svc.restoreEntry(out.entryId, ports()), /Another section uses code "HAL"/);
    assert.equal(await prisma.sku.count(), 0);
    assert.equal(await prisma.trashEntry.count(), 1, "kayit cop kutusunda kalir");
    assert.equal(await prisma.section.count(), 1);
  });

  test("cakisma: ayni adli bolum varsa ad sonekle geri yuklenir", async () => {
    const s = await seed();
    const out = await svc.deleteToTrash({ kind: "section", ids: [s.section.id] }, { deleteEtsyDrafts: false }, ports());
    await prisma.section.create({ data: { name: "Halloween", code: "HLW" } });
    const r = await svc.restoreEntry(out.entryId, ports());
    assert.match(r.warnings.join(" "), /Restored as/);
    const sec = await prisma.section.findUniqueOrThrow({ where: { id: s.section.id } });
    assert.match(sec.name, /^Hallowe\w* \(restored\)$/);
    assert.ok(sec.name.length <= 24, "Etsy bolum basligi siniri (24)");
  });

  test("Etsy kimligi baska ilanda kullaniliyorsa uygulama ilani 'gonderilmemis' olarak gelir", async () => {
    const s = await seed();
    const out = await svc.deleteToTrash({ kind: "listing", ids: [s.l1.id] }, { deleteEtsyDrafts: false }, ports());
    await prisma.listing.create({ data: { title: "Reimport", description: "d", price: 1, origin: "imported", etsyListingId: "111" } });
    const r = await svc.restoreEntry(out.entryId, ports());
    assert.match(r.warnings.join(" "), /Marked as unsent/);
    const l1 = await prisma.listing.findUniqueOrThrow({ where: { id: s.l1.id } });
    assert.equal(l1.etsyListingId, null);
  });
});

describe("ice aktarilan ilan", () => {
  test("uygulamadan kaldir -> cop kutusu; Etsy'ye dokunulmaz; yeniden iceri aktarildiysa geri yuklenemez", async () => {
    const s = await seed();
    fake.etsyState = { 999: "active" };
    const out = await svc.deleteToTrash({ kind: "listing", ids: [s.li.id] }, { deleteEtsyDrafts: true }, ports());
    assert.deepEqual(fake.etsyRemoved, [], "imported ilan Etsy'de asla silinmez");
    assert.equal(out.counts.importedRemoved, 1);
    assert.equal(await prisma.listing.findUnique({ where: { id: s.li.id } }), null);
    await prisma.listing.create({ data: { title: "again", description: "d", price: 1, origin: "imported", etsyListingId: "999" } });
    await assert.rejects(svc.restoreEntry(out.entryId, ports()), /reimported/);
  });
});

describe("tasarim silme", () => {
  test("ilanli SKU'da tasarim silinir: kalanlar yeniden numaralanir, Design listesi kisalir, gorsel kalkar, ilan dirty; imported'a dokunulmaz", async () => {
    const s = await seed();
    const preview = await svc.previewDelete({ kind: "design", ids: [s.designs[1].id] });
    assert.equal(preview.listingsAction, "modify");
    assert.equal(preview.listings.length, 1);
    assert.equal(preview.importedListings, 1);
    assert.equal(preview.becomesSku, false);

    const liBefore = await prisma.listing.findUniqueOrThrow({ where: { id: s.li.id } });
    const out = await svc.deleteToTrash({ kind: "design", ids: [s.designs[1].id] }, { deleteEtsyDrafts: false }, ports());
    assert.deepEqual(fake.etsyRemoved, []);
    assert.deepEqual(new Set(fake.trashed), new Set(["drv-file-a2", "drv-gm-2"]));

    const designs = await prisma.skuDesign.findMany({ where: { skuId: s.skuA.id }, orderBy: { number: "asc" }, include: { files: true } });
    assert.deepEqual(designs.map((d) => d.number), [1, 2]);
    assert.equal(designs[1].id, s.designs[2].id);
    assert.equal(designs[1].files[0].fileName, "HAL-0001 - 2.png");
    const gm3 = await prisma.generatedMockup.findUniqueOrThrow({ where: { id: s.gms[2].id } });
    assert.equal(gm3.designNumber, 2);
    assert.equal(gm3.fileName, "HAL-0001 - 2 - Black - Front.jpg");
    assert.ok(fake.renamed.some(([id, name]) => id === "drv-gm-3" && name === gm3.fileName));

    const l1 = await prisma.listing.findUniqueOrThrow({ where: { id: s.l1.id }, include: { images: { orderBy: { rank: "asc" } } } });
    assert.equal(l1.syncStatus, "dirty");
    assert.deepEqual(l1.images.map((i) => i.rank), [1, 2]);
    assert.deepEqual(l1.images.map((i) => i.driveFileId), ["drv-gm-1", "drv-gm-3"]);
    const q = JSON.parse(l1.personalization) as { text: string; options: string[] }[];
    assert.deepEqual(q.find((x) => x.text === "Design")?.options, ["Design 1", "Design 2"]);
    const liAfter = await prisma.listing.findUniqueOrThrow({ where: { id: s.li.id } });
    assert.deepEqual(liAfter, liBefore, "imported ilan degismez");

    // Geri yukle: tasarim SKU'nun sonuna eklenir (3), dosya adi yeni numarayi alir, Design listesi 3'e cikar
    const r = await svc.restoreEntry(out.entryId, ports());
    assert.deepEqual(r.warnings, []);
    const after = await prisma.skuDesign.findMany({ where: { skuId: s.skuA.id }, orderBy: { number: "asc" }, include: { files: true } });
    assert.deepEqual(after.map((d) => d.number), [1, 2, 3]);
    assert.equal(after[2].id, s.designs[1].id);
    assert.equal(after[2].files[0].fileName, "HAL-0001 - 3.png");
    assert.deepEqual(new Set(fake.untrashed), new Set(["drv-file-a2", "drv-gm-2"]));
    assert.ok(fake.renamed.some(([id, name]) => id === "drv-file-a2" && name === "HAL-0001 - 3.png"));
    const l1b = await prisma.listing.findUniqueOrThrow({ where: { id: s.l1.id }, include: { images: { orderBy: { rank: "asc" } } } });
    assert.equal(l1b.images.length, 3);
    assert.deepEqual(l1b.images.map((i) => i.rank), [1, 2, 3]);
    const q2 = JSON.parse(l1b.personalization) as { text: string; options: string[] }[];
    assert.deepEqual(q2.find((x) => x.text === "Design")?.options, ["Design 1", "Design 2", "Design 3"]);
  });

  test("SKU'nun son tasarimi silinirse SKU silmeye donusur (onizleme ve sonuc)", async () => {
    const s = await seed();
    const preview = await svc.previewDelete({ kind: "design", ids: [(await prisma.skuDesign.findFirstOrThrow({ where: { skuId: s.skuB.id } })).id] });
    assert.equal(preview.becomesSku, true);
    assert.equal(preview.kind, "sku");
    const out = await svc.deleteToTrash({ kind: "design", ids: [(await prisma.skuDesign.findFirstOrThrow({ where: { skuId: s.skuB.id } })).id] }, { deleteEtsyDrafts: false }, ports());
    assert.equal(out.becameSku, true);
    assert.equal(await prisma.sku.findUnique({ where: { id: s.skuB.id } }), null);
    // SKU numarasi geri alinmaz
    assert.equal((await prisma.section.findUniqueOrThrow({ where: { id: s.section.id } })).nextSkuNumber, 3);
    const l2 = await prisma.listing.findUnique({ where: { id: s.l2.id } });
    assert.equal(l2, null, "SKU'nun uygulama ilani silinir");
  });
});

describe("diger silmeler", () => {
  test("uretilen mockup: ilan gorselleri kalkar + dirty; geri yuklemede gorsel sona eklenir", async () => {
    const s = await seed();
    const out = await svc.deleteToTrash({ kind: "generatedMockup", ids: [s.gms[0].id] }, { deleteEtsyDrafts: false }, ports());
    assert.deepEqual(fake.trashed, ["drv-gm-1"]);
    const l1 = await prisma.listing.findUniqueOrThrow({ where: { id: s.l1.id }, include: { images: { orderBy: { rank: "asc" } } } });
    assert.equal(l1.syncStatus, "dirty");
    assert.deepEqual(l1.images.map((i) => i.rank), [1, 2]);
    await svc.restoreEntry(out.entryId, ports());
    const l1b = await prisma.listing.findUniqueOrThrow({ where: { id: s.l1.id }, include: { images: { orderBy: { rank: "asc" } } } });
    assert.deepEqual(l1b.images.map((i) => i.driveFileId), ["drv-gm-2", "drv-gm-3", "drv-gm-1"]);
    assert.deepEqual(fake.untrashed, ["drv-gm-1"]);
  });

  test("profil: ilanlar kalir (profileId null), geri yuklemede yeniden baglanir; ad cakismasi sonekle", async () => {
    const s = await seed();
    const out = await svc.deleteToTrash({ kind: "profile", ids: [s.profile.id] }, { deleteEtsyDrafts: false }, ports());
    assert.equal(await prisma.profileMedia.count(), 0);
    assert.equal(await prisma.profileMockupLink.count(), 0);
    assert.equal(await prisma.libraryMockup.count(), 1); // kutuphane mockup'lari profille silinmez
    assert.equal(await prisma.generatedMockup.count(), 0);
    assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: s.l1.id } })).profileId, null);
    assert.deepEqual(fake.trashed, ["drv-profile"]);
    await prisma.listingProfile.create({ data: { name: "Comfort Colors", description: "x", price: 1 } });
    const r = await svc.restoreEntry(out.entryId, ports());
    assert.match(r.warnings.join(" "), /Restored as/);
    assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: s.l1.id } })).profileId, s.profile.id);
    assert.equal(await prisma.generatedMockup.count(), 3);
    assert.equal(await prisma.profileMedia.count(), 1);
    assert.equal(await prisma.profileMockupLink.count(), 1); // profil baglantilari geri gelir
  });

  test("profil medyasi ve bos mockup silinir / geri yuklenir", async () => {
    const s = await seed();
    const media = await prisma.profileMedia.findFirstOrThrow({ where: { profileId: s.profile.id } });
    const blank = await prisma.libraryMockup.findFirstOrThrow();
    const a = await svc.deleteToTrash({ kind: "profileMedia", ids: [media.id] }, { deleteEtsyDrafts: false }, ports());
    const b = await svc.deleteToTrash({ kind: "blankMockup", ids: [blank.id] }, { deleteEtsyDrafts: false }, ports());
    assert.deepEqual(new Set(fake.trashed), new Set(["drv-media-1", "drv-blank-1"]));
    assert.equal(await prisma.profileMedia.count(), 0);
    await svc.restoreEntry(a.entryId, ports());
    await svc.restoreEntry(b.entryId, ports());
    assert.equal(await prisma.profileMedia.count(), 1);
    assert.equal(await prisma.libraryMockup.count(), 1);
    assert.equal(await prisma.profileMockupLink.count(), 1); // mockup baglantisi geri gelir
  });

  test("kutuphane mockup'i silinince baglantilar kalkar; renk bu arada silinmisse yeniden olusur, ayni adli renk varsa ona baglanir", async () => {
    const s = await seed();
    const blank = await prisma.libraryMockup.findFirstOrThrow();
    const preview = await svc.previewDelete({ kind: "blankMockup", ids: [blank.id] });
    assert.match(preview.warnings.join(" "), /1 profiles will be unlinked/);
    const a = await svc.deleteToTrash({ kind: "blankMockup", ids: [blank.id] }, { deleteEtsyDrafts: false }, ports());
    assert.equal(await prisma.libraryMockup.count(), 0);
    assert.equal(await prisma.profileMockupLink.count(), 0);
    // renk silindi -> restore renk + mockup + baglanti
    await prisma.mockupColor.deleteMany({});
    const r1 = await svc.restoreEntry(a.entryId, ports());
    assert.match(r1.warnings.join(" "), /Recreated/);
    assert.equal(await prisma.mockupColor.count(), 1);
    assert.equal(await prisma.profileMockupLink.count(), 1);
    // ikinci tur: ayni adli (farkli kimlikli) renk var -> ona baglanir
    const b = await svc.deleteToTrash({ kind: "blankMockup", ids: [blank.id] }, { deleteEtsyDrafts: false }, ports());
    await prisma.mockupColor.deleteMany({});
    const other = await prisma.mockupColor.create({ data: { name: "BLACK", shade: "dark", rank: 1 } });
    await svc.restoreEntry(b.entryId, ports());
    assert.equal((await prisma.libraryMockup.findFirstOrThrow()).colorId, other.id);
    assert.equal(await prisma.mockupColor.count(), 1);
    void s;
  });

  test("toplu SKU silme tek kayit olusturur; sayac degismez", async () => {
    const s = await seed();
    const out = await svc.deleteToTrash({ kind: "sku", ids: [s.skuA.id, s.skuB.id] }, { deleteEtsyDrafts: false }, ports());
    assert.equal(await prisma.trashEntry.count(), 1);
    assert.equal(out.counts.skus, 2);
    assert.equal((await prisma.section.findUniqueOrThrow({ where: { id: s.section.id } })).nextSkuNumber, 3);
    assert.deepEqual(new Set(fake.trashed), new Set(["drv-sku-a", "drv-file-b1"]));
    await svc.restoreEntry(out.entryId, ports());
    assert.equal(await prisma.sku.count(), 2);
  });

  test("bolumsuz SKU geri yukleme: bolum silinmisse acik hata", async () => {
    const s = await seed();
    const skuOut = await svc.deleteToTrash({ kind: "sku", ids: [s.skuB.id] }, { deleteEtsyDrafts: false }, ports());
    await svc.deleteToTrash({ kind: "section", ids: [s.section.id] }, { deleteEtsyDrafts: false }, ports());
    await assert.rejects(svc.restoreEntry(skuOut.entryId, ports()), /Restore the parent section/);
  });
});

describe("cop kutusu temizligi", () => {
  test("suresi dolanlar silinir, digerleri kalir; Drive'a dokunulmaz; bosalt ve tek tek kalici sil", async () => {
    const s = await seed();
    const a = await svc.deleteToTrash({ kind: "listing", ids: [s.l1.id] }, { deleteEtsyDrafts: false }, ports());
    const b = await svc.deleteToTrash({ kind: "listing", ids: [s.l2.id] }, { deleteEtsyDrafts: false }, ports());
    const c = await svc.deleteToTrash({ kind: "listing", ids: [s.li.id] }, { deleteEtsyDrafts: false }, ports());
    const e = await prisma.trashEntry.findUniqueOrThrow({ where: { id: a.entryId } });
    assert.ok(e.expiresAt.getTime() - e.deletedAt.getTime() === 30 * 24 * 3600 * 1000, "30 gun saklama");
    await prisma.trashEntry.update({ where: { id: a.entryId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const trashedBefore = [...fake.trashed];
    assert.equal(await svc.purgeExpired(), 1);
    assert.deepEqual(fake.trashed, trashedBefore);
    assert.deepEqual(fake.untrashed, []);
    assert.equal(await prisma.trashEntry.count(), 2);
    assert.equal(await svc.purgeEntry(b.entryId), true);
    const list = await svc.listTrash();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, c.entryId);
    assert.ok(list[0].daysLeft >= 29);
    assert.equal(await svc.emptyTrash(), 1);
    // Silinen kaydi geri yuklemek artik mumkun degil
    await assert.rejects(svc.restoreEntry(a.entryId, ports()), /Record missing/);
    // Kalici silinen listing geri gelmez
    assert.equal(await prisma.listing.findUnique({ where: { id: s.l1.id } }), null);
  });
});

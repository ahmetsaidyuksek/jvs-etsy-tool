// Silinenler (cop kutusu) uctan uca deneme betigi: dev.db'nin KOPYASI uzerinde calisir (dev.db'ye, Drive'a, Etsy'ye dokunmaz).
// Calistirma:  npx --yes tsx@4.20.6 scripts/trash-roundtrip.ts
// Senaryo: bolum (5 SKU x 3 tasarim, dosya, mockup, ilan+gorsel+varyasyon, 1 ice aktarilan ilan) -> sil -> Silinenler
//          -> geri yukle -> TUM tablolar birebir ayni mi? -> tekrar sil -> suresini doldur -> temizlik (purge).
import "../src/test-support/server-only-stub";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trash-roundtrip-"));
const copy = path.join(dir, "dev-copy.db");
fs.copyFileSync(path.join(root, "dev.db"), copy);
process.env.DATABASE_URL = `file:${copy.split(path.sep).join("/")}`;
delete process.env.TURSO_AUTH_TOKEN;

const log = (m: string) => console.log(`  ok - ${m}`);

async function main() {
  const { prisma } = await import("../src/lib/db");
  const svc = await import("../src/lib/trash/service");
  const { TABLE_ORDER, DELEGATE } = await import("../src/lib/trash/model");

  const fake = { trashed: [] as string[], untrashed: [] as string[], etsyRemoved: [] as number[] };
  const ports: import("../src/lib/trash/service").Ports = {
    drive: {
      connected: async () => true,
      trash: async (id) => void fake.trashed.push(id),
      untrash: async (id) => void fake.untrashed.push(id),
      rename: async () => undefined,
    },
    etsy: { getState: async () => "draft", remove: async (id) => void fake.etsyRemoved.push(id) },
    writesEnabled: true,
    now: () => new Date(),
  };

  // --- Tohum ---
  const profile = await prisma.listingProfile.create({ data: { name: "RT Profile", description: "d", price: 2500 } });
  const section = await prisma.section.create({
    data: { name: "RT Section", code: "RTS", nextSkuNumber: 6, etsySectionId: "777001", origin: "app", etsyCreatedAt: new Date(), driveFolderId: "drv-rt-section" },
  });
  const skuIds: string[] = [];
  let listingCount = 0;
  for (let n = 1; n <= 5; n++) {
    const code = `RTS-000${n}`;
    const sku = await prisma.sku.create({ data: { sectionId: section.id, number: n, code, displayName: code, status: "ready" } });
    skuIds.push(sku.id);
    const gmFiles: string[] = [];
    for (let d = 1; d <= 3; d++) {
      const design = await prisma.skuDesign.create({ data: { skuId: sku.id, number: d } });
      await prisma.skuFile.create({ data: { skuId: sku.id, designId: design.id, role: "front", fileName: `${code} - ${d}.png`, mimeType: "image/png", sizeBytes: 10, driveFileId: `rt-f-${n}-${d}`, status: "uploaded" } });
      await prisma.generatedMockup.create({
        data: { skuId: sku.id, profileId: profile.id, runId: `r${n}`, designId: design.id, designNumber: d, blankMockupId: "b", driveFileId: `rt-g-${n}-${d}`, fileName: `${code} - ${d} - Black - Front.jpg`, sizeBytes: 5, rank: d, status: "uploaded" },
      });
      gmFiles.push(`rt-g-${n}-${d}`);
    }
    await prisma.listing.create({
      data: {
        title: `RT listing ${n}`, description: "d", price: 2500, sku: `${code}-RT`, origin: "app", etsyListingId: String(880000 + n), etsyCreatedAt: new Date(),
        syncStatus: "synced", skuId: sku.id, sectionId: section.id, profileId: profile.id,
        images: { create: gmFiles.map((f, i) => ({ url: `/x/${i}`, rank: i + 1, driveFileId: f, source: "mockup", etsyImageId: `e${n}${i}` })) },
        variations: { create: [{ propertyName: "Size", value: "S" }, { propertyName: "Size", value: "M" }] },
      },
    });
    listingCount++;
  }
  const imported = await prisma.listing.create({
    data: { title: "RT imported", description: "d", price: 1000, origin: "imported", etsyListingId: "990001", syncStatus: "synced", state: "active", skuId: skuIds[0], sectionId: section.id },
  });

  const dump = async (skipUpdated: string[] = []) => {
    const out: Record<string, unknown[]> = {};
    for (const t of TABLE_ORDER) {
      const rows = await (prisma as unknown as Record<string, { findMany: (a: object) => Promise<Record<string, unknown>[]> }>)[DELEGATE[t]].findMany({ orderBy: { id: "asc" } });
      out[t] = rows.map((r) => {
        const c = { ...r };
        if (skipUpdated.includes(t)) delete c.updatedAt;
        return JSON.parse(JSON.stringify(c));
      });
    }
    return out;
  };

  const before = await dump(["Listing"]);
  const totals = Object.fromEntries(Object.entries(before).map(([k, v]) => [k, v.length]));
  console.log("tohum:", JSON.stringify(totals));

  // --- Onizleme ---
  const preview = await svc.previewDelete({ kind: "section", ids: [section.id] });
  assert.equal(preview.counts.skus, 5);
  assert.equal(preview.counts.designs, 15);
  assert.equal(preview.counts.generatedMockups, 15);
  assert.equal(preview.counts.listings, listingCount);
  assert.equal(preview.importedListings, 1);
  assert.equal(preview.confirm.phrase, "RT Section");
  log("onizleme sayilari dogru ve onay metni = bolum adi");

  // --- Sil ---
  const out = await svc.deleteToTrash({ kind: "section", ids: [section.id] }, { deleteEtsyDrafts: false }, ports);
  assert.equal(await prisma.section.count(), 0);
  assert.equal(await prisma.sku.count(), 0);
  assert.equal(await prisma.skuFile.count(), 0);
  assert.equal(await prisma.generatedMockup.count(), 0);
  assert.equal(await prisma.listingImage.count(), 0);
  assert.equal(await prisma.listingVariation.count(), 0);
  assert.equal(await prisma.listingProfile.count(), 1);
  assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: imported.id } })).skuId, null);
  assert.equal(await prisma.listing.count(), 1);
  assert.equal(await prisma.trashEntry.count(), 1);
  assert.deepEqual(fake.trashed, ["drv-rt-section"]);
  assert.deepEqual(fake.etsyRemoved, []);
  log("silme: tum satirlar kalkti, ice aktarilan ilan korundu (baglari koptu), Etsy'ye dokunulmadi, yalniz bolum klasoru Drive cop kutusuna");

  // --- Geri yukle ---
  const restored = await svc.restoreEntry(out.entryId, ports);
  assert.deepEqual(restored.warnings, []);
  assert.equal(await prisma.trashEntry.count(), 0);
  const after = await dump(["Listing"]);
  assert.deepEqual(after, before);
  assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: imported.id } })).skuId, skuIds[0]);
  assert.equal((await prisma.section.findFirstOrThrow()).nextSkuNumber, 6);
  assert.deepEqual(fake.untrashed, ["drv-rt-section"]);
  log("geri yukleme: tum tablolar birebir ayni (Listing.updatedAt hariç), SKU sayaci 6, Drive klasoru geri alindi");

  // --- Etsy taslak secenegiyle sil -> geri yukle: gonderilmemis ---
  const out2 = await svc.deleteToTrash({ kind: "section", ids: [section.id] }, { deleteEtsyDrafts: true }, ports);
  assert.equal(fake.etsyRemoved.length, listingCount);
  assert.ok(!fake.etsyRemoved.some((x) => x === 990001), "imported ilan Etsy'de silinmez");
  assert.equal(out2.etsyDeleted, listingCount);
  await svc.restoreEntry(out2.entryId, ports);
  const l = await prisma.listing.findMany({ where: { origin: "app" } });
  assert.ok(l.every((x) => x.etsyListingId === null && x.syncStatus === "local"));
  log(`Etsy taslak silme: ${listingCount} taslak (imported hariç) silindi; geri yuklenen ilanlar 'gonderilmemis'`);

  // --- Purge ---
  const out3 = await svc.deleteToTrash({ kind: "section", ids: [section.id] }, { deleteEtsyDrafts: false }, ports);
  assert.equal(await svc.purgeExpired(), 0, "suresi dolmayan silinmez");
  await prisma.trashEntry.update({ where: { id: out3.entryId }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const untrashedBefore = fake.untrashed.length;
  assert.equal(await svc.purgeExpired(), 1);
  assert.equal(await prisma.trashEntry.count(), 0);
  assert.equal(await prisma.section.count(), 0, "purge sonrasi geri donus yok");
  assert.equal(fake.untrashed.length, untrashedBefore);
  await assert.rejects(svc.restoreEntry(out3.entryId, ports), /Kayıt bulunamadı/);
  log("purge: suresi dolan kayit silindi, Drive'a dokunulmadi, geri yukleme artik mumkun degil");

  await prisma.$disconnect();
}

main()
  .then(() => {
    console.log("PASS");
  })
  .catch((err) => {
    console.error("FAIL", err);
    process.exitCode = 1;
  })
  .finally(() => {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // gecici dizin sonra temizlenir
    }
  });

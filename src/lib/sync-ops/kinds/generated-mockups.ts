import "server-only";
import { prisma } from "@/lib/db";
import { renameFile } from "@/lib/drive";
import { defineSyncKind, SyncOpError } from "../define";
import { applyFileOps } from "./file-ops";
import { assertDriveConnected, lookupFiles } from "./files-lookup";
import { affectedListingWarnings, planTrackedFiles } from "./files-plan";
import { parseScope } from "./scope";

async function computePlan(scope?: string) {
  await assertDriveConnected();
  const sc = parseScope(scope, ["profile", "sku"]);
  if (scope && !sc) throw new SyncOpError("Geçersiz kapsam.");
  const where = sc ? (sc.type === "sku" ? { skuId: sc.id } : { profileId: sc.id }) : {};
  const rows = await prisma.generatedMockup.findMany({
    where: { ...where, status: { in: ["uploaded", "trashed"] }, driveFileId: { not: null } },
    include: { sku: { select: { code: true } }, profile: { select: { name: true } } },
  });
  const files = rows.map((r) => ({
    dbId: r.id,
    label: `${r.sku.code} / ${r.profile.name}: ${r.fileName}`,
    driveFileId: r.driveFileId!,
    status: r.status,
    // Uretimde bilerek cope tasinmis satirlarda ad denetlenmez
    expectedName: r.status === "uploaded" ? r.fileName : undefined,
  }));
  const remote = await lookupFiles(files.map((f) => f.driveFileId));
  const missingIds = files
    .filter((f) => {
      const r = remote[f.driveFileId];
      return r === "missing" || (typeof r === "object" && "trashed" in r && r.trashed);
    })
    .map((f) => f.driveFileId);
  const images = missingIds.length
    ? await prisma.listingImage.findMany({
        where: { driveFileId: { in: missingIds } },
        select: { driveFileId: true, listing: { select: { id: true, title: true, origin: true } } },
      })
    : [];
  const warnings = affectedListingWarnings(
    missingIds,
    images.map((i) => ({ driveFileId: i.driveFileId!, listingId: i.listing.id, listingTitle: i.listing.title, origin: i.listing.origin })),
  );
  return planTrackedFiles({ kind: "generated-mockups", title: "Üretilen mockuplar", files, remote, extraWarnings: warnings });
}

/** Satiri ve APP ilanlarindaki ayni Drive dosyali gorselleri siler; yayindaki ilanlari "dirty" yapar. Imported ilanlara dokunmaz. */
async function deleteGenerated(id: string): Promise<string[]> {
  const row = await prisma.generatedMockup.findUnique({ where: { id }, select: { driveFileId: true } });
  if (!row) return [];
  const warnings: string[] = [];
  await prisma.$transaction(async (tx) => {
    if (row.driveFileId) {
      const images = await tx.listingImage.findMany({
        where: { driveFileId: row.driveFileId },
        select: { id: true, listingId: true, listing: { select: { origin: true, title: true, syncStatus: true } } },
      });
      const importedTitles = new Set<string>();
      const touched = new Map<string, string>(); // listingId -> syncStatus
      const imageIds: string[] = [];
      for (const im of images) {
        if (im.listing.origin === "imported") {
          importedTitles.add(im.listing.title);
          continue;
        }
        imageIds.push(im.id);
        touched.set(im.listingId, im.listing.syncStatus);
      }
      if (imageIds.length > 0) await tx.listingImage.deleteMany({ where: { id: { in: imageIds } } });
      for (const [listingId, syncStatus] of touched) {
        const rest = await tx.listingImage.findMany({ where: { listingId }, orderBy: { rank: "asc" }, select: { id: true, rank: true } });
        for (let i = 0; i < rest.length; i++) {
          if (rest[i].rank !== i + 1) await tx.listingImage.update({ where: { id: rest[i].id }, data: { rank: i + 1 } });
        }
        if (syncStatus === "synced") await tx.listing.update({ where: { id: listingId }, data: { syncStatus: "dirty" } });
      }
      for (const t of importedTitles) warnings.push(`İçe aktarılan ilan "${t}" değiştirilmedi; görseli ilanda kaldı.`);
    }
    await tx.generatedMockup.delete({ where: { id } });
  });
  return warnings;
}

export const generatedMockupsKind = defineSyncKind({
  plan: computePlan,
  async applyItems(_scope, items) {
    return applyFileOps(items, {
      delete: deleteGenerated,
      restore: async () => undefined,
      move: async () => undefined,
      rename: async (id) => {
        const r = await prisma.generatedMockup.findUnique({ where: { id } });
        if (!r?.driveFileId) throw new Error("Drive dosyası yok.");
        await renameFile(r.driveFileId, r.fileName);
      },
    });
  },
});

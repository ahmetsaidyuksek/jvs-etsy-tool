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
    where: { ...where, status: "uploaded", driveFileId: { not: null } },
    include: { sku: { select: { code: true } }, profile: { select: { name: true } } },
  });
  const files = rows.map((r) => ({
    dbId: r.id,
    label: `${r.sku.code} / ${r.profile.name}: ${r.fileName}`,
    driveFileId: r.driveFileId!,
    status: r.status,
    expectedName: r.fileName,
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
        select: { driveFileId: true, listing: { select: { id: true, title: true } } },
      })
    : [];
  const warnings = affectedListingWarnings(
    missingIds,
    images.map((i) => ({ driveFileId: i.driveFileId!, listingId: i.listing.id, listingTitle: i.listing.title })),
  );
  return planTrackedFiles({ kind: "generated-mockups", title: "Üretilen mockuplar", files, remote, extraWarnings: warnings });
}

export const generatedMockupsKind = defineSyncKind({
  plan: computePlan,
  async applyItems(_scope, items) {
    return applyFileOps(items, {
      // Silme yok: "trashed" olarak isaretlenir; yeniden uretimde yenisi olusur
      missing: async (id) => void (await prisma.generatedMockup.updateMany({ where: { id, status: "uploaded" }, data: { status: "trashed" } })),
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

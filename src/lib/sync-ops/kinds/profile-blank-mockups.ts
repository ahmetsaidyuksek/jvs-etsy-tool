import "server-only";
import { prisma } from "@/lib/db";
import { renameFile } from "@/lib/drive";
import { MEDIA_FOLDER_NAMES, mockupFieldsOf, planMockupNames } from "@/lib/profile-media/types";
import { defineSyncKind } from "../define";
import { applyFileOps, moveBackTo, subfolderId } from "./file-ops";
import { assertDriveConnected, lookupFiles } from "./files-lookup";
import { planTrackedFiles } from "./files-plan";

type DbMockup = Parameters<typeof mockupFieldsOf>[0] & { id: string; colorValue: string; mimeType: string; rank: number; createdAt: Date };
/** DB satirindan ad-planlama satiri (eski satirlarda viewLabel tek gorunum sayilir). */
const nameRow = (m: DbMockup) => ({ id: m.id, colorValue: m.colorValue, mimeType: m.mimeType, rank: m.rank, createdAt: m.createdAt, ...mockupFieldsOf(m) });

async function computePlan(scope?: string) {
  await assertDriveConnected();
  const profiles = await prisma.listingProfile.findMany({
    where: scope ? { id: scope } : undefined,
    select: {
      id: true,
      name: true,
      driveFolderId: true,
      blankMockups: true,
    },
  });
  const files = [];
  for (const p of profiles) {
    const folder = await subfolderId(p.driveFolderId, MEDIA_FOLDER_NAMES.mockups);
    // Hedef adlar profilin TUM mockup'lari uzerinden (cakisma eki deterministik) hesaplanir.
    const names = planMockupNames(p.blankMockups.map(nameRow));
    for (const m of p.blankMockups) {
      if (!m.driveFileId || (m.status !== "uploaded" && m.status !== "failed")) continue;
      files.push({ dbId: m.id, label: `${p.name}: ${m.fileName}`, driveFileId: m.driveFileId, status: m.status, expectedName: names.get(m.id), expectedParentId: folder });
    }
  }
  const remote = await lookupFiles(files.map((f) => f.driveFileId));
  return planTrackedFiles({ kind: "profile-blank-mockups", title: "Boş mockuplar", files, remote });
}

export const profileBlankMockupsKind = defineSyncKind({
  plan: computePlan,
  async applyItems(_scope, items) {
    return applyFileOps(items, {
      delete: async (id) => void (await prisma.blankMockup.deleteMany({ where: { id } })),
      restore: async (id) =>
        void (await prisma.blankMockup.updateMany({ where: { id, status: "failed", driveFileId: { not: null } }, data: { status: "uploaded" } })),
      rename: async (id) => {
        const m = await prisma.blankMockup.findUnique({ where: { id } });
        if (!m?.driveFileId) throw new Error("Drive dosyası yok.");
        const all = await prisma.blankMockup.findMany({ where: { profileId: m.profileId } });
        const to = planMockupNames(all.map(nameRow)).get(id);
        if (!to) throw new Error("Hedef ad hesaplanamadı.");
        await renameFile(m.driveFileId, to);
        if (to !== m.fileName) await prisma.blankMockup.update({ where: { id }, data: { fileName: to } });
      },
      move: async (id) => {
        const m = await prisma.blankMockup.findUnique({ where: { id }, include: { profile: { select: { driveFolderId: true } } } });
        const folder = await subfolderId(m?.profile.driveFolderId ?? null, MEDIA_FOLDER_NAMES.mockups);
        if (!m?.driveFileId || !folder) throw new Error("Hedef klasör bulunamadı.");
        await moveBackTo(m.driveFileId, folder);
      },
    });
  },
});

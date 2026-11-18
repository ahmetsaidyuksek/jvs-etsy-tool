import "server-only";
import { prisma } from "@/lib/db";
import { MEDIA_FOLDER_NAMES } from "@/lib/profile-media/types";
import { defineSyncKind } from "../define";
import { applyFileOps, moveBackTo, subfolderId } from "./file-ops";
import { assertDriveConnected, lookupFiles } from "./files-lookup";
import { planTrackedFiles } from "./files-plan";

async function computePlan(scope?: string) {
  await assertDriveConnected();
  const profiles = await prisma.listingProfile.findMany({
    where: scope ? { id: scope } : undefined,
    select: {
      id: true,
      name: true,
      driveFolderId: true,
      media: { where: { driveFileId: { not: null }, status: { in: ["uploaded", "failed"] } } },
    },
  });
  const files = [];
  for (const p of profiles) {
    const folder = await subfolderId(p.driveFolderId, MEDIA_FOLDER_NAMES.fixed);
    for (const m of p.media) {
      files.push({ dbId: m.id, label: `${p.name}: ${m.fileName}`, driveFileId: m.driveFileId!, status: m.status, expectedParentId: folder });
    }
  }
  const remote = await lookupFiles(files.map((f) => f.driveFileId));
  return planTrackedFiles({ kind: "profile-media", title: "Sabit fotoğraf / video", files, remote });
}

export const profileMediaKind = defineSyncKind({
  plan: computePlan,
  async applyItems(_scope, items) {
    return applyFileOps(items, {
      missing: async (id) => void (await prisma.profileMedia.updateMany({ where: { id, status: "uploaded" }, data: { status: "failed" } })),
      restore: async (id) =>
        void (await prisma.profileMedia.updateMany({ where: { id, status: "failed", driveFileId: { not: null } }, data: { status: "uploaded" } })),
      move: async (id) => {
        const m = await prisma.profileMedia.findUnique({ where: { id }, include: { profile: { select: { driveFolderId: true } } } });
        const folder = await subfolderId(m?.profile.driveFolderId ?? null, MEDIA_FOLDER_NAMES.fixed);
        if (!m?.driveFileId || !folder) throw new Error("Hedef klasör bulunamadı.");
        await moveBackTo(m.driveFileId, folder);
      },
    });
  },
});

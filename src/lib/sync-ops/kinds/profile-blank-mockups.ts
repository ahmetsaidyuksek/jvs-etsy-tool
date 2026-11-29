import "server-only";
import { peekFeatureFolder } from "@/lib/drive/feature-folders";
import { prisma } from "@/lib/db";
import { getConnectionInfo, renameFile } from "@/lib/drive";
import { LIBRARY_FOLDER_NAME } from "@/lib/mockup-library/types";
import { ensureLibraryFolder } from "@/lib/mockup-library/service";
import { mockupFieldsOf, planMockupNames } from "@/lib/profile-media/types";
import { defineSyncKind } from "../define";
import { applyFileOps, moveBackTo } from "./file-ops";
import { assertDriveConnected, lookupFiles } from "./files-lookup";
import { planTrackedFiles } from "./files-plan";

/** Kutuphane klasoru henuz yokken kullanilan yer tutucu: hicbir Drive dosyasinin ust klasoru olamaz, bu yuzden "tasi" onerilir; uygulamada klasor olusturulur. */
const PENDING_FOLDER = "__library-folder-pending__";

type DbMockup = Parameters<typeof mockupFieldsOf>[0] & { id: string; garmentType: string; mimeType: string; rank: number; createdAt: Date; color: { name: string } };
/** DB satirindan ad-planlama satiri (eski satirlarda viewLabel tek gorunum sayilir). */
const nameRow = (m: DbMockup) => ({ id: m.id, colorValue: m.color.name, garmentType: m.garmentType, mimeType: m.mimeType, rank: m.rank, createdAt: m.createdAt, ...mockupFieldsOf(m) });

/**
 * Bos mockup KUTUPHANESI: Drive adlari yeni kurala (Renk - Tisort turu - Cinsiyet - Tasarim yeri - Gorunum - Aciklama) uymali ve dosyalar
 * "Etsy Tasarimlari/Bos Mockuplar" klasorunde olmali (eski profil klasorlerindekiler TASINIR; kopyalanmaz). Kapsam kullanilmaz.
 */
async function computePlan() {
  await assertDriveConnected();
  const info = await getConnectionInfo();
  const existing = await peekFeatureFolder("mockupLibrary");
  const expectedParentId = existing ?? (info?.rootFolderId ? PENDING_FOLDER : null);
  const mockups = await prisma.libraryMockup.findMany({ include: { color: { select: { name: true } } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  // Hedef adlar kutuphanenin TUM mockup'lari uzerinden (cakisma eki deterministik) hesaplanir.
  const names = planMockupNames(mockups.map(nameRow));
  const files = [];
  for (const m of mockups) {
    if (!m.driveFileId || (m.status !== "uploaded" && m.status !== "failed")) continue;
    files.push({
      dbId: m.id,
      label: `${m.color.name}: ${m.fileName}`,
      driveFileId: m.driveFileId,
      status: m.status,
      expectedName: names.get(m.id),
      expectedParentId,
      moveNote: `Drive klasörü: profil klasöründen "${LIBRARY_FOLDER_NAME}" klasörüne taşınacak.`,
    });
  }
  const remote = await lookupFiles(files.map((f) => f.driveFileId));
  return planTrackedFiles({ kind: "profile-blank-mockups", title: "Boş mockuplar (kütüphane)", files, remote });
}

export const profileBlankMockupsKind = defineSyncKind({
  plan: computePlan,
  async applyItems(_scope, items) {
    return applyFileOps(items, {
      delete: async (id) => void (await prisma.libraryMockup.deleteMany({ where: { id } })),
      restore: async (id) =>
        void (await prisma.libraryMockup.updateMany({ where: { id, status: "failed", driveFileId: { not: null } }, data: { status: "uploaded" } })),
      rename: async (id) => {
        const m = await prisma.libraryMockup.findUnique({ where: { id } });
        if (!m?.driveFileId) throw new Error("Drive dosyası yok.");
        const all = await prisma.libraryMockup.findMany({ include: { color: { select: { name: true } } } });
        const to = planMockupNames(all.map(nameRow)).get(id);
        if (!to) throw new Error("Hedef ad hesaplanamadı.");
        await renameFile(m.driveFileId, to);
        if (to !== m.fileName) await prisma.libraryMockup.update({ where: { id }, data: { fileName: to } });
      },
      move: async (id) => {
        const m = await prisma.libraryMockup.findUnique({ where: { id } });
        if (!m?.driveFileId) throw new Error("Drive dosyası yok.");
        const folder = await ensureLibraryFolder();
        await moveBackTo(m.driveFileId, folder);
      },
    });
  },
});

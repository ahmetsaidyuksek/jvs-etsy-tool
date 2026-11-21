import "server-only";
import { prisma } from "@/lib/db";
import { copyProfileName, partitionCopyable } from "@/lib/copy/plan";
import { copyFile, getConnectionInfo } from "@/lib/drive";
import { UploadError, errorMessage as message } from "@/lib/uploads/core";
import { ensureMediaSubfolder } from "./service";

export type CopyProfileResult = {
  id: string;
  name: string;
  isActive: boolean;
  /** Kopyalanan Drive dosyalari */
  copiedPhotos: number;
  copiedVideos: number;
  copiedMockups: number;
  /** Yuklenmemis/hatali oldugu icin kopyalanmayan satirlar */
  skippedRows: number;
  /** Kullaniciya gosterilecek uyarilar (kopyalanamayan dosyalar, Drive bagli degil...) */
  warnings: string[];
};

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "P2002";
}

/** Dosyalari kucuk gruplar halinde (Drive'i bogmamak icin) sirayla isler. */
async function inBatches<T>(items: readonly T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(fn));
}

/**
 * Profili kopyalar: "<ad> (kopya)" adiyla, TUM profil alanlariyla (aktiflik dahil kaynakla ayni). Ilanlar kopyalanmaz.
 * `withMedia` aciksa bos mockup satirlari (baski kutulariyla) ve sabit medya satirlari kopyalanir ve Drive dosyalari
 * Drive `files.copy` ile yeni profilin klasorune kopyalanir. Tek tek dosya hatasi kopyalamayi durdurmaz (uyari olur).
 */
export async function copyProfile(sourceId: string, opts: { withMedia: boolean }): Promise<CopyProfileResult | null> {
  const src = await prisma.listingProfile.findUnique({
    where: { id: sourceId },
    include: {
      media: { orderBy: [{ rank: "asc" }, { createdAt: "asc" }] },
      blankMockups: { orderBy: [{ rank: "asc" }, { createdAt: "asc" }] },
    },
  });
  if (!src) return null;
  const { id: _id, createdAt: _c, updatedAt: _u, media, blankMockups, driveFolderId: _d, ...fields } = src;
  void _id;
  void _c;
  void _u;
  void _d;

  const names = new Set((await prisma.listingProfile.findMany({ select: { name: true } })).map((p) => p.name));
  let created: { id: string; name: string; isActive: boolean } | null = null;
  for (let attempt = 0; attempt < 5 && !created; attempt++) {
    const name = copyProfileName(src.name, names);
    try {
      // Kopya kendi Drive klasorunu ilk medya kopyasinda alir; aktiflik kaynakla ayni kalir.
      created = await prisma.listingProfile.create({ data: { ...fields, name, driveFolderId: null }, select: { id: true, name: true, isActive: true } });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      names.add(name); // yaris: ayni anda baska kopya olustu; siradaki adi dene
    }
  }
  if (!created) throw new UploadError("Kopya adı üretilemedi.");

  const result: CopyProfileResult = {
    id: created.id,
    name: created.name,
    isActive: created.isActive,
    copiedPhotos: 0,
    copiedVideos: 0,
    copiedMockups: 0,
    skippedRows: 0,
    warnings: [],
  };
  if (!opts.withMedia || (media.length === 0 && blankMockups.length === 0)) return result;

  if (!(await getConnectionInfo())) {
    result.warnings.push("Google Drive bağlı değil; boş mockup'lar ve sabit medya kopyalanmadı.");
    return result;
  }

  const fixed = partitionCopyable(media);
  const mockups = partitionCopyable(blankMockups);
  result.skippedRows = fixed.skipped + mockups.skipped;

  if (fixed.copy.length > 0) {
    let folderId: string | null = null;
    try {
      folderId = await ensureMediaSubfolder(created.id, "fixed");
    } catch (err) {
      result.warnings.push(`Sabit medya klasörü hazırlanamadı: ${message(err, "hata")}`);
    }
    if (folderId) {
      const target = folderId;
      await inBatches(fixed.copy, 4, async (m) => {
        try {
          const f = await copyFile(m.driveFileId!, m.fileName, target);
          await prisma.profileMedia.create({
            data: {
              profileId: created!.id,
              kind: m.kind,
              fileName: m.fileName,
              originalName: m.originalName,
              mimeType: m.mimeType,
              sizeBytes: m.sizeBytes,
              width: m.width,
              height: m.height,
              durationSec: m.durationSec,
              rank: m.rank,
              driveFileId: f.id,
              status: "uploaded",
            },
          });
          if (m.kind === "video") result.copiedVideos++;
          else result.copiedPhotos++;
        } catch (err) {
          result.warnings.push(`"${m.fileName}" kopyalanamadı: ${message(err, "hata")}`);
        }
      });
    }
  }

  if (mockups.copy.length > 0) {
    let folderId: string | null = null;
    try {
      folderId = await ensureMediaSubfolder(created.id, "mockups");
    } catch (err) {
      result.warnings.push(`Boş mockup klasörü hazırlanamadı: ${message(err, "hata")}`);
    }
    if (folderId) {
      const target = folderId;
      await inBatches(mockups.copy, 4, async (b) => {
        try {
          const f = await copyFile(b.driveFileId!, b.fileName, target);
          await prisma.blankMockup.create({
            data: {
              profileId: created!.id,
              colorValue: b.colorValue,
              viewLabel: b.viewLabel,
              viewNote: b.viewNote,
              genders: b.genders,
              placements: b.placements,
              views: b.views,
              rank: b.rank,
              fileName: b.fileName,
              originalName: b.originalName,
              mimeType: b.mimeType,
              sizeBytes: b.sizeBytes,
              width: b.width,
              height: b.height,
              driveFileId: f.id,
              status: "uploaded",
              printAreas: b.printAreas,
            },
          });
          result.copiedMockups++;
        } catch (err) {
          result.warnings.push(`"${b.fileName}" kopyalanamadı: ${message(err, "hata")}`);
        }
      });
    }
  }
  if (result.skippedRows > 0) result.warnings.push(`${result.skippedRows} dosya yüklenmemiş/hatalı olduğu için kopyalanmadı.`);
  return result;
}

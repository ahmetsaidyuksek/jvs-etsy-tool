import "server-only";
import { prisma, sharedPrisma } from "@/lib/db";
import { copyProfileName, partitionCopyable } from "@/lib/copy/plan";
import { copyFile, getConnectionInfo } from "@/lib/drive";
import { UploadError, errorMessage as message } from "@/lib/uploads/core";
import { ensureMediaSubfolder } from "./service";

export type CopyProfileResult = {
  id: string;
  name: string;
  isActive: boolean;
  /** Kopyalanan Drive dosyalari (copiedMockups: kopyalanan profil-mockup BAGLANTISI; dosya kopyalanmaz) */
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
 * Bos mockup BAGLANTILARI (kutuphane mockup'lari; renk eslesmesi dahil) her zaman kopyalanir (yalnizca veritabani; dosya kopyalanmaz).
 * `withMedia` aciksa sabit medya satirlari kopyalanir ve Drive dosyalari Drive `files.copy` ile yeni profilin klasorune kopyalanir.
 * Tek tek dosya hatasi kopyalamayi durdurmaz (uyari olur).
 */
export async function copyProfile(sourceId: string, opts: { withMedia: boolean }): Promise<CopyProfileResult | null> {
  const src = await sharedPrisma.listingProfile.findUnique({
    where: { id: sourceId },
    include: {
      media: { orderBy: [{ rank: "asc" }, { createdAt: "asc" }] },
      mockupLinks: { orderBy: [{ rank: "asc" }, { createdAt: "asc" }] },
    },
  });
  if (!src) return null;
  const { id: _id, homeShopId, createdAt: _c, updatedAt: _u, media, mockupLinks, driveFolderId: _d, ...fields } = src;
  const { getBusinessScope }=await import("@/lib/business-scope");
  if(homeShopId!==(await getBusinessScope()).shopRecordId){
    Object.assign(fields,{shippingProfileId:null,returnPolicyId:null,readinessStateId:null,productionPartnerIds:"[]"});
  }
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
  if (!created) throw new UploadError("Could not generate a name for the copy.");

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
  if (mockupLinks.length > 0) {
    await prisma.profileMockupLink.createMany({
      data: mockupLinks.map((l) => ({ profileId: created!.id, libraryMockupId: l.libraryMockupId, colorValue: l.colorValue, rank: l.rank })),
    });
    result.copiedMockups = mockupLinks.length;
  }
  if (!opts.withMedia || media.length === 0) return result;

  if (!(await getConnectionInfo())) {
    result.warnings.push("Drive disconnected. Fixed media not copied.");
    return result;
  }

  const fixed = partitionCopyable(media);
  result.skippedRows = fixed.skipped;

  if (fixed.copy.length > 0) {
    let folderId: string | null = null;
    try {
      folderId = await ensureMediaSubfolder(created.id, "fixed");
    } catch (err) {
      result.warnings.push(`Could not prepare fixed media folder: ${message(err, "error")}`);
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
          result.warnings.push(`Could not copy "${m.fileName}": ${message(err, "error")}`);
        }
      });
    }
  }

  if (result.skippedRows > 0) result.warnings.push(`Skipped ${result.skippedRows} missing or invalid files.`);
  return result;
}

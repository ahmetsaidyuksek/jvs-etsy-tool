import "server-only";
import { prisma } from "@/lib/db";
import { DriveError, createResumableUpload, getConnectionInfo, getUploadedFile, trashFile } from "@/lib/drive";
import { SectionError, ensureSkuFolder, reserveSkus } from "@/lib/sections/service";
import type { FileRole } from "@/lib/sections/types";
import {
  MIME_EXTENSION,
  type PrepareUploadInput,
  type PrepareUploadResult,
  type PreparedFile,
  type PreparedSku,
} from "./types";

/** Kullaniciya gosterilebilecek Turkce hata. */
export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

function message(err: unknown, fallback: string): string {
  if (err instanceof UploadError || err instanceof SectionError || err instanceof DriveError) return err.message;
  return fallback;
}

async function assertConnected(): Promise<void> {
  if (!(await getConnectionInfo())) throw new UploadError("Google Drive bağlı değil. Ayarlar'dan bağlanın.");
}

/** Sinirli es zamanlilikla calistirir; sirayi korur. */
async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/** `<SKU kodu>_<rol>.<uzanti>`; "other" dosyalari `_other1`, `_other2`... */
export function driveFileNames(code: string, files: { role: FileRole; ext: string }[]): string[] {
  let others = 0;
  return files.map((f) => {
    if (f.role === "other") return `${code}_other${++others}.${f.ext}`;
    return `${code}_${f.role}.${f.ext}`;
  });
}

const ROLE_TR: Record<FileRole, string> = { front: "Ön", back: "Arka", sleeve: "Kol", other: "Diğer" };

function validateGroups(input: PrepareUploadInput): void {
  for (const g of input.groups) {
    for (const role of ["front", "back", "sleeve"] as const) {
      if (g.files.filter((f) => f.role === role).length > 1) {
        throw new UploadError(`"${g.displayName}": en fazla bir ${ROLE_TR[role]} dosyası olabilir.`);
      }
    }
  }
}

async function openSession(
  skuFile: { id: string; fileName: string; mimeType: string; sizeBytes: number },
  parentId: string,
  origin: string,
): Promise<Omit<PreparedFile, "clientKey">> {
  try {
    const { uploadUrl } = await createResumableUpload({
      name: skuFile.fileName,
      parentId,
      mimeType: skuFile.mimeType,
      size: skuFile.sizeBytes,
      origin,
    });
    return { skuFileId: skuFile.id, uploadUrl };
  } catch (err) {
    const error = message(err, "Yükleme oturumu açılamadı.");
    await prisma.skuFile.update({ where: { id: skuFile.id }, data: { status: "failed" } });
    return { skuFileId: skuFile.id, uploadUrl: null, error };
  }
}

/**
 * Bölüm başına SKU kodlarını ayırır, Drive klasörlerini hazırlar, SkuFile satırlarını (pending) açar ve her dosya
 * için tarayıcıya verilecek resumable yükleme adresini üretir. Dosya baytları sunucudan geçmez.
 */
export async function prepareUpload(input: PrepareUploadInput, origin: string): Promise<PrepareUploadResult> {
  validateGroups(input);
  await assertConnected();

  const sectionIds = [...new Set(input.groups.map((g) => g.sectionId))];
  const sections = await prisma.section.findMany({ where: { id: { in: sectionIds } }, select: { id: true } });
  if (sections.length !== sectionIds.length) throw new UploadError("Seçilen bölümlerden biri bulunamadı.");

  const result = new Map<string, PreparedSku>();
  const reserved = new Map<string, { skuId: string; code: string }>();

  // 1) Bölüm başına SKU ayırma (gruplar giriş sırasıyla numaralanır).
  for (const sectionId of sectionIds) {
    const groups = input.groups.filter((g) => g.sectionId === sectionId);
    try {
      const skus = await reserveSkus(
        sectionId,
        groups.length,
        groups.map((g) => ({ displayName: g.displayName, inkTone: g.inkTone })),
      );
      groups.forEach((g, i) => reserved.set(g.clientKey, { skuId: skus[i].id, code: skus[i].code }));
    } catch (err) {
      const error = message(err, "SKU kodları ayrılamadı.");
      for (const g of groups) {
        result.set(g.clientKey, { clientKey: g.clientKey, skuId: null, code: null, sectionId, files: [], error });
      }
    }
  }

  // 2) Klasör + SkuFile + yükleme oturumları.
  const work = input.groups.filter((g) => reserved.has(g.clientKey));
  await mapLimit(work, 4, async (g) => {
    const { skuId, code } = reserved.get(g.clientKey)!;
    const base: PreparedSku = { clientKey: g.clientKey, skuId, code, sectionId: g.sectionId, files: [] };
    try {
      const folder = await ensureSkuFolder(skuId);
      const names = driveFileNames(
        code,
        g.files.map((f) => ({ role: f.role, ext: MIME_EXTENSION[f.mimeType] })),
      );
      const rows = [];
      for (let i = 0; i < g.files.length; i++) {
        const f = g.files[i];
        rows.push(
          await prisma.skuFile.create({
            data: { skuId, role: f.role, fileName: names[i], mimeType: f.mimeType, sizeBytes: f.size, status: "pending" },
          }),
        );
      }
      const sessions = await mapLimit(rows, 6, (row) => openSession(row, folder.driveFolderId, origin));
      base.files = sessions.map((s, i) => ({ ...s, clientKey: g.files[i].clientKey }));
    } catch (err) {
      // SKU taslak olarak bölümde kalır; kullanıcı oradan silebilir.
      base.error = message(err, "Tasarım klasörü hazırlanamadı.");
    }
    result.set(g.clientKey, base);
  });

  return { skus: input.groups.map((g) => result.get(g.clientKey)!) };
}

/** Yüklenen dosyayı Drive'dan doğrular ve SkuFile/Sku durumunu günceller. */
export async function completeFile(skuFileId: string, driveFileId: string): Promise<{ skuId: string }> {
  await assertConnected();
  const row = await prisma.skuFile.findUnique({ where: { id: skuFileId }, include: { sku: true } });
  if (!row) throw new UploadError("Dosya kaydı bulunamadı.");
  if (row.status === "uploaded" && row.driveFileId === driveFileId) return { skuId: row.skuId };
  const folderId = row.sku.driveFolderId;

  const fail = async (msg: string): Promise<never> => {
    await prisma.skuFile.updateMany({ where: { id: row.id, status: { not: "uploaded" } }, data: { status: "failed" } });
    throw new UploadError(msg);
  };
  if (!folderId) return fail("SKU klasörü bulunamadı.");

  let meta;
  try {
    meta = await getUploadedFile(driveFileId);
  } catch (err) {
    return fail(message(err, "Yüklenen dosya doğrulanamadı."));
  }
  if (!meta.parents?.includes(folderId)) return fail("Dosya beklenen klasörde değil.");
  if (Number(meta.size) !== row.sizeBytes) return fail("Dosya boyutu beklenenle eşleşmiyor; yükleme eksik olabilir.");

  try {
    await prisma.$transaction([
      prisma.skuFile.update({ where: { id: row.id }, data: { status: "uploaded", driveFileId: meta.id } }),
      prisma.sku.update({ where: { id: row.skuId }, data: { status: "ready" } }),
    ]);
  } catch {
    return fail("Dosya kaydedilemedi (bu Drive dosyası başka bir kayda bağlı olabilir).");
  }
  return { skuId: row.skuId };
}

export async function failFile(skuFileId: string): Promise<void> {
  await prisma.skuFile.updateMany({ where: { id: skuFileId, status: { not: "uploaded" } }, data: { status: "failed" } });
}

/** Başarısız dosya için YENİ bir resumable oturum açar (aynı SkuFile satırı). */
export async function retryFile(skuFileId: string, origin: string): Promise<{ uploadUrl: string }> {
  await assertConnected();
  const row = await prisma.skuFile.findUnique({ where: { id: skuFileId }, include: { sku: true } });
  if (!row) throw new UploadError("Dosya kaydı bulunamadı.");
  if (row.status === "uploaded") throw new UploadError("Bu dosya zaten yüklenmiş.");
  const folderId = row.sku.driveFolderId ?? (await ensureSkuFolder(row.skuId)).driveFolderId;
  try {
    const { uploadUrl } = await createResumableUpload({
      name: row.fileName,
      parentId: folderId,
      mimeType: row.mimeType,
      size: row.sizeBytes,
      origin,
    });
    await prisma.skuFile.update({ where: { id: row.id }, data: { status: "pending" } });
    return { uploadUrl };
  } catch (err) {
    throw new UploadError(message(err, "Yükleme oturumu açılamadı."));
  }
}

/**
 * İlanı olmayan SKU'yu siler: Drive klasörü ÇÖPE taşınır (kalıcı silme yok), satır silinir.
 * Bölümün nextSkuNumber değeri değişmez; numara yeniden kullanılmaz.
 */
export async function deleteSku(skuId: string): Promise<{ sectionId: string }> {
  const sku = await prisma.sku.findUnique({ where: { id: skuId }, include: { _count: { select: { listings: true } } } });
  if (!sku) throw new UploadError("Tasarım bulunamadı.");
  if (sku._count.listings > 0) throw new UploadError("Bu tasarımın ilanı var; silinemez.");
  if (sku.driveFolderId) {
    try {
      await trashFile(sku.driveFolderId);
    } catch (err) {
      if (!(err instanceof DriveError && err.status === 404)) {
        throw new UploadError(`Drive klasörü çöpe taşınamadı: ${message(err, "bilinmeyen hata")}`);
      }
    }
  }
  await prisma.sku.delete({ where: { id: sku.id } });
  return { sectionId: sku.sectionId };
}

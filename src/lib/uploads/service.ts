import "server-only";
import { prisma } from "@/lib/db";
import { isDesignRole } from "@/lib/design-roles";
import { createResumableUpload, getConnectionInfo, getUploadedFile, trashFile, DriveError } from "@/lib/drive";
import { ensureSkuFolder, reserveSkus } from "@/lib/sections/service";
import { UploadError, errorMessage as message, mapLimit } from "./core";
import { refreshSku } from "./designs";
import { designFileName } from "./naming";
import type { KnownDuplicate } from "./checks/duplicates";
import type {
  AddDesignsInput,
  PrepareUploadInput,
  PrepareUploadResult,
  PreparedDesign,
  PreparedFile,
  PreparedSku,
} from "./types";
import { MAX_DESIGNS_PER_SKU } from "./types";

export { UploadError };

async function assertConnected(): Promise<void> {
  if (!(await getConnectionInfo())) throw new UploadError("Google Drive bağlı değil. Ayarlar'dan bağlanın.");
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

type DesignInput = PrepareUploadInput["skus"][number]["designs"][number];

/**
 * Bir SKU'ya `startNumber`'dan başlayarak tasarımlar ekler: SkuDesign + SkuFile (pending) satırları ve her dosya için
 * resumable oturumu. Dosya adları `designFileName` ile üretilir.
 */
async function createDesigns(
  sku: { id: string; code: string },
  folderId: string,
  startNumber: number,
  designs: DesignInput[],
  origin: string,
): Promise<PreparedDesign[]> {
  const out: PreparedDesign[] = [];
  for (let i = 0; i < designs.length; i++) {
    const d = designs[i];
    const number = startNumber + i;
    const design = await prisma.skuDesign.create({
      data: { skuId: sku.id, number, inkTone: d.inkTone, originalName: d.originalName ?? d.files.find((f) => f.role === "front")?.name ?? null },
    });
    const rows: Awaited<ReturnType<typeof prisma.skuFile.create>>[] = [];
    for (const f of d.files) {
      rows.push(
        await prisma.skuFile.create({
          data: {
            skuId: sku.id,
            designId: design.id,
            role: f.role,
            fileName: designFileName(sku.code, number, f.role, f.ext),
            originalName: f.name,
            mimeType: f.mimeType,
            sizeBytes: f.size,
            status: "pending",
          },
        }),
      );
    }
    const sessions = await mapLimit(rows, 6, (row) => openSession(row, folderId, origin));
    out.push({
      clientKey: d.clientKey,
      designId: design.id,
      number,
      files: sessions.map((s, k) => ({ ...s, clientKey: d.files[k].clientKey, fileName: rows[k].fileName })),
    });
  }
  await refreshSku(sku.id);
  return out;
}

/**
 * Bölüm başına SKU kodlarını ayırır, Drive klasörlerini hazırlar, SkuDesign (1..N) ve SkuFile (pending) satırlarını açar
 * ve her dosya için tarayıcıya verilecek resumable yükleme adresini üretir. Dosya baytları sunucudan geçmez.
 */
export async function prepareUpload(input: PrepareUploadInput, origin: string): Promise<PrepareUploadResult> {
  await assertConnected();

  const sectionIds = [...new Set(input.skus.map((g) => g.sectionId))];
  const sections = await prisma.section.findMany({ where: { id: { in: sectionIds } }, select: { id: true } });
  if (sections.length !== sectionIds.length) throw new UploadError("Seçilen bölümlerden biri bulunamadı.");

  const result = new Map<string, PreparedSku>();
  const reserved = new Map<string, { skuId: string; code: string }>();

  // 1) Bölüm başına SKU ayırma (SKU'lar giriş sırasıyla numaralanır).
  for (const sectionId of sectionIds) {
    const group = input.skus.filter((g) => g.sectionId === sectionId);
    try {
      const skus = await reserveSkus(sectionId, group.length);
      group.forEach((g, i) => reserved.set(g.clientKey, { skuId: skus[i].id, code: skus[i].code }));
    } catch (err) {
      const error = message(err, "SKU kodları ayrılamadı.");
      for (const g of group) {
        result.set(g.clientKey, { clientKey: g.clientKey, skuId: null, code: null, sectionId, designs: [], error });
      }
    }
  }

  // 2) Klasör + tasarımlar + dosyalar + yükleme oturumları.
  const work = input.skus.filter((g) => reserved.has(g.clientKey));
  await mapLimit(work, 4, async (g) => {
    const { skuId, code } = reserved.get(g.clientKey)!;
    const base: PreparedSku = { clientKey: g.clientKey, skuId, code, sectionId: g.sectionId, designs: [] };
    try {
      const folder = await ensureSkuFolder(skuId);
      base.designs = await createDesigns({ id: skuId, code }, folder.driveFolderId, 1, g.designs, origin);
    } catch (err) {
      // SKU taslak olarak bölümde kalır; kullanıcı oradan silebilir.
      base.error = message(err, "Tasarım klasörü hazırlanamadı.");
    }
    result.set(g.clientKey, base);
  });

  return { skus: input.skus.map((g) => result.get(g.clientKey)!) };
}

/** Var olan SKU'ya yeni tasarımlar ekler (N+1...); kodlar ve klasör aynı kalır. */
export async function addDesigns(input: AddDesignsInput, origin: string): Promise<{ sku: PreparedSku }> {
  await assertConnected();
  const sku = await prisma.sku.findUnique({ where: { id: input.skuId }, select: { id: true, code: true, sectionId: true } });
  if (!sku) throw new UploadError("SKU bulunamadı.");
  const folder = await ensureSkuFolder(sku.id).catch((err) => {
    throw new UploadError(message(err, "Tasarım klasörü hazırlanamadı."));
  });
  const max = await prisma.skuDesign.aggregate({ where: { skuId: sku.id }, _max: { number: true } });
  const start = (max._max.number ?? 0) + 1;
  if (start - 1 + input.designs.length > MAX_DESIGNS_PER_SKU) throw new UploadError(`Bir SKU'da en fazla ${MAX_DESIGNS_PER_SKU} tasarım olabilir.`);
  let designs: PreparedDesign[];
  try {
    designs = await createDesigns(sku, folder.driveFolderId, start, input.designs, origin);
  } catch (err) {
    throw new UploadError(message(err, "Tasarımlar hazırlanamadı (aynı anda başka bir ekleme yapılmış olabilir)."));
  }
  return { sku: { clientKey: sku.id, skuId: sku.id, code: sku.code, sectionId: sku.sectionId, designs } };
}

/** Yüklenen dosyayı Drive'dan doğrular ve SkuFile/Sku durumunu günceller. */
export async function completeFile(skuFileId: string, driveFileId: string, contentHash?: string | null): Promise<{ skuId: string }> {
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
    await prisma.skuFile.update({ where: { id: row.id }, data: { status: "uploaded", driveFileId: meta.id, ...(contentHash ? { contentHash } : {}) },
    });
  } catch {
    return fail("Dosya kaydedilemedi (bu Drive dosyası başka bir kayda bağlı olabilir).");
  }
  // SKU, her tasarımın ön dosyası yüklenince "ready" olur.
  await refreshSku(row.skuId);
  return { skuId: row.skuId };
}

/** Verilen SHA-256 ozetlerine sahip, daha once yuklenmis dosyalari doner (ozet basina bir eslesme yeterli degil: hepsi). */
export async function findDuplicateHashes(hashes: string[]): Promise<KnownDuplicate[]> {
  if (hashes.length === 0) return [];
  const rows = await prisma.skuFile.findMany({
    where: { contentHash: { in: hashes }, status: "uploaded" },
    select: {
      contentHash: true,
      role: true,
      design: { select: { number: true } },
      sku: { select: { code: true, section: { select: { name: true } } } },
    },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
  return rows.flatMap((r) =>
    r.contentHash && isDesignRole(r.role)
      ? [{ hash: r.contentHash, skuCode: r.sku.code, designNumber: r.design.number, role: r.role, sectionName: r.sku.section.name }]
      : [],
  );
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
 * Boşalan numara, bölümdeki bir sonraki yeni SKU'ya verilir (bkz. reserveSkus).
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

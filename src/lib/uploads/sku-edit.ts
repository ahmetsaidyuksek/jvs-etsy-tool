import { DESIGN_ROLES } from "@/lib/design-roles";
import "server-only";
import { prisma } from "@/lib/db";
import { DriveError, createResumableUpload, getConnectionInfo, getFile, getUploadedFile, moveFile, renameFile, trashFile } from "@/lib/drive";
import { SectionError, ensureSectionFolder, ensureSkuFolder, reserveSkuNumber } from "@/lib/sections/service";
import { UploadError, errorMessage } from "./core";
import { refreshSku, syncDriveFileNames } from "./designs";
import { planMoveSku, type MoveSkuPlan } from "./move-sku";
import { designFileName, type DesignRole } from "./naming";
import { MAX_FILE_BYTES, MIME_EXTENSION, UPLOAD_MIME_TYPES } from "./types";

const ROLES: readonly string[] = DESIGN_ROLES;

async function assertConnected(): Promise<void> {
  if (!(await getConnectionInfo())) throw new UploadError("Google Drive bağlı değil. Ayarlar'dan bağlanın.");
}

// --- Not ------------------------------------------------------------------------------------

export async function updateSkuNotes(skuId: string, notes: string): Promise<void> {
  const text = notes.trim().slice(0, 2000);
  const res = await prisma.sku.updateMany({ where: { id: skuId }, data: { notes: text ? text : null } });
  if (res.count !== 1) throw new UploadError("SKU bulunamadı.");
}

// --- Dosya degistirme / ekleme / kaldirma ------------------------------------------------------

export type PreparedDesignFile = { skuFileId: string; uploadUrl: string; fileName: string };

/**
 * Tasarimin bir dosyasi icin Drive'a dogrudan yukleme oturumu acar (kanonik adla).
 * replace: var olan satir korunur (eski dosya yukleme bitince `completeReplace` ile degisir); add: yeni arka/kol satiri (pending) acilir.
 */
export async function prepareDesignFile(input: {
  designId: string;
  role: string;
  mode: "replace" | "add";
  mimeType: string;
  size: number;
  origin: string;
}): Promise<PreparedDesignFile> {
  await assertConnected();
  if (!ROLES.includes(input.role)) throw new UploadError("Geçersiz dosya türü.");
  const mime = input.mimeType as (typeof UPLOAD_MIME_TYPES)[number];
  if (!(UPLOAD_MIME_TYPES as readonly string[]).includes(mime)) throw new UploadError("Yalnızca PNG, JPG veya WEBP yüklenebilir.");
  if (input.size < 1 || input.size > MAX_FILE_BYTES) throw new UploadError("Dosya boş olamaz ve 100 MB'ı aşamaz.");
  const design = await prisma.skuDesign.findUnique({
    where: { id: input.designId },
    include: { sku: { select: { id: true, code: true } }, files: true },
  });
  if (!design) throw new UploadError("Tasarım bulunamadı.");
  const existing = design.files.find((f) => f.role === input.role);
  if (input.mode === "replace" && !existing) throw new UploadError("Değiştirilecek dosya bulunamadı.");
  if (input.mode === "add" && (existing || input.role === "front")) throw new UploadError("Bu tasarımda bu dosya zaten var.");
  const folder = await ensureSkuFolder(design.sku.id).catch((err) => {
    throw new UploadError(errorMessage(err, "SKU klasörü hazırlanamadı."));
  });
  const fileName = designFileName(design.sku.code, design.number, input.role as DesignRole, MIME_EXTENSION[mime]);
  let uploadUrl: string;
  try {
    ({ uploadUrl } = await createResumableUpload({ name: fileName, parentId: folder.driveFolderId, mimeType: mime, size: input.size, origin: input.origin }));
  } catch (err) {
    throw new UploadError(errorMessage(err, "Yükleme oturumu açılamadı."));
  }
  if (existing) return { skuFileId: existing.id, uploadUrl, fileName };
  try {
    const row = await prisma.skuFile.create({
      data: { skuId: design.sku.id, designId: design.id, role: input.role, fileName, mimeType: mime, sizeBytes: input.size, status: "pending" },
    });
    return { skuFileId: row.id, uploadUrl, fileName };
  } catch {
    throw new UploadError("Dosya kaydı açılamadı (aynı anda başka bir işlem yapılmış olabilir).");
  }
}

/**
 * Degistirme yuklemesini tamamlar: yeni Drive dosyasini dogrular, SkuFile satirini gunceller (ad, tur, boyut, ozet),
 * sonra eski (uygulamanin izledigi) Drive dosyasini COPE tasir. Kalici silme yok.
 */
export async function completeReplace(input: {
  skuFileId: string;
  driveFileId: string;
  contentHash?: string | null;
  originalName?: string | null;
}): Promise<{ skuId: string; warnings: string[] }> {
  await assertConnected();
  const row = await prisma.skuFile.findUnique({ where: { id: input.skuFileId }, include: { sku: true, design: true } });
  if (!row) throw new UploadError("Dosya kaydı bulunamadı.");
  if (row.driveFileId === input.driveFileId) return { skuId: row.skuId, warnings: [] };
  const folderId = row.sku.driveFolderId;
  const discard = async (msg: string): Promise<never> => {
    await trashFile(input.driveFileId).catch(() => undefined); // yalnizca yeni yuklenen dosya
    throw new UploadError(msg);
  };
  if (!folderId) return discard("SKU klasörü bulunamadı.");
  let meta;
  try {
    meta = await getUploadedFile(input.driveFileId);
  } catch (err) {
    throw new UploadError(errorMessage(err, "Yüklenen dosya doğrulanamadı."));
  }
  if (!meta.parents?.includes(folderId)) throw new UploadError("Dosya beklenen klasörde değil.");
  const size = Number(meta.size);
  const mime = meta.mimeType as (typeof UPLOAD_MIME_TYPES)[number];
  if (!(UPLOAD_MIME_TYPES as readonly string[]).includes(mime)) return discard("Yüklenen dosya PNG/JPG/WEBP değil.");
  if (!Number.isFinite(size) || size < 1 || size > MAX_FILE_BYTES) return discard("Yüklenen dosya boyutu geçersiz.");
  const fileName = designFileName(row.sku.code, row.design.number, row.role as DesignRole, MIME_EXTENSION[mime]);
  const oldDriveId = row.driveFileId;
  try {
    await prisma.skuFile.update({
      where: { id: row.id },
      data: {
        driveFileId: meta.id,
        fileName,
        mimeType: mime,
        sizeBytes: size,
        status: "uploaded",
        contentHash: input.contentHash ?? null,
        ...(input.originalName ? { originalName: input.originalName.slice(0, 255) } : {}),
      },
    });
  } catch {
    return discard("Dosya kaydedilemedi.");
  }
  const warnings: string[] = [];
  if (meta.name !== fileName) {
    await renameFile(meta.id, fileName).catch((err) => warnings.push(`Yeni dosya yeniden adlandırılamadı: ${errorMessage(err, "bilinmeyen hata")}`));
  }
  if (oldDriveId) {
    try {
      await trashFile(oldDriveId);
    } catch (err) {
      if (!(err instanceof DriveError && err.status === 404)) warnings.push(`Eski dosya Drive'da çöpe taşınamadı: ${errorMessage(err, "bilinmeyen hata")}`);
    }
  }
  await refreshSku(row.skuId);
  return { skuId: row.skuId, warnings };
}

/** Arka/kol dosyasini kaldirir: Drive dosyasi COPE tasinir, satir silinir. On dosya kaldirilamaz. */
export async function removeDesignFile(skuFileId: string): Promise<{ skuId: string }> {
  const row = await prisma.skuFile.findUnique({ where: { id: skuFileId } });
  if (!row) throw new UploadError("Dosya bulunamadı.");
  if (row.role === "front") throw new UploadError("Ön dosya kaldırılamaz; değiştirebilir veya tasarımı silebilirsiniz.");
  if (row.driveFileId) {
    try {
      await trashFile(row.driveFileId);
    } catch (err) {
      if (!(err instanceof DriveError && err.status === 404)) throw new UploadError(`Drive dosyası çöpe taşınamadı: ${errorMessage(err, "bilinmeyen hata")}`);
    }
  }
  await prisma.skuFile.delete({ where: { id: row.id } });
  await refreshSku(row.skuId);
  return { skuId: row.skuId };
}

// --- SKU'yu baska bolume tasima ----------------------------------------------------------------

export type MovePreview = {
  oldCode: string;
  newCode: string;
  /** Yeni numara onizlemede tahmindir (gercek numara tasima aninda ayrilir) */
  estimated: boolean;
  targetSectionName: string;
  fileRenames: number;
  renameSamples: { from: string; to: string }[];
  hasDriveFolder: boolean;
  listingsUpdated: number;
  listingsMarkedDirty: number;
  listingsRetitled: number;
  /** Etsy SKU alani yeni kodla yeniden uretilecek ilan sayisi */
  listingsResku: number;
  skuSamples: { from: string; to: string }[];
  /** Adi degisecek uretilmis mockup dosyalari */
  mockupRenames: number;
  importedSkipped: number;
};

async function loadForMove(skuId: string) {
  const sku = await prisma.sku.findUnique({
    where: { id: skuId },
    include: {
      section: true,
      files: { select: { id: true, role: true, fileName: true, driveFileId: true, design: { select: { number: true } } } },
      listings: { select: { id: true, origin: true, title: true, syncStatus: true, etsyListingId: true, sku: true } },
      generatedMockups: { where: { status: { not: "trashed" } }, select: { id: true, fileName: true, driveFileId: true } },
    },
  });
  if (!sku) throw new UploadError("SKU bulunamadı.");
  return sku;
}

async function loadTarget(sectionId: string, currentSectionId: string) {
  if (sectionId === currentSectionId) throw new UploadError("SKU zaten bu bölümde.");
  const target = await prisma.section.findUnique({ where: { id: sectionId } });
  if (!target || !target.isActive) throw new UploadError("Hedef bölüm bulunamadı veya pasif.");
  return target;
}

async function toPlan(sku: Awaited<ReturnType<typeof loadForMove>>, targetCode: string, newNumber: number): Promise<MoveSkuPlan> {
  // Cakisma kontrolu icin: bu SKU'nun disindaki ilanlarin Etsy SKU alanlari
  const others = await prisma.listing.findMany({
    where: { sku: { not: null }, OR: [{ skuId: null }, { skuId: { not: sku.id } }] },
    select: { sku: true },
  });
  return planMoveSku({
    mockups: sku.generatedMockups,
    takenListingSkus: others.map((o) => o.sku as string),
    oldCode: sku.code,
    targetSectionCode: targetCode,
    newNumber,
    files: sku.files.map((f) => ({ id: f.id, role: f.role, fileName: f.fileName, designNumber: f.design.number, driveFileId: f.driveFileId })),
    listings: sku.listings,
  });
}

export async function previewMoveSku(skuId: string, targetSectionId: string): Promise<MovePreview> {
  const sku = await loadForMove(skuId);
  const target = await loadTarget(targetSectionId, sku.sectionId);
  const plan = await toPlan(sku, target.code, target.nextSkuNumber);
  const u = plan.listings.updates;
  return {
    oldCode: sku.code,
    newCode: plan.newCode,
    estimated: true,
    targetSectionName: target.name,
    fileRenames: plan.renames.length,
    renameSamples: plan.renames.slice(0, 4).map((r) => ({ from: r.from, to: r.to })),
    hasDriveFolder: sku.driveFolderId !== null,
    listingsUpdated: u.length,
    listingsMarkedDirty: u.filter((x) => x.markDirty).length,
    listingsRetitled: u.filter((x) => x.newTitle !== null).length,
    listingsResku: u.filter((x) => x.newSku !== null).length,
    skuSamples: u.flatMap((x) => {
      const cur = sku.listings.find((l) => l.id === x.id)?.sku;
      return x.newSku && cur ? [{ from: cur, to: x.newSku }] : [];
    }).slice(0, 3),
    mockupRenames: plan.mockupRenames.length,
    importedSkipped: plan.listings.skippedImported,
  };
}

/**
 * Drive'i veritabanindaki duruma esitler: SKU klasoru bolum klasorunun altinda ve adi SKU kodu olsun, dosya adlari DB'deki gibi olsun.
 * Tekrar denenebilir (idempotent); hatalar uyari olarak doner.
 */
export async function syncSkuDrive(skuId: string): Promise<{ renamed: number; warnings: string[] }> {
  const sku = await prisma.sku.findUnique({ where: { id: skuId }, include: { section: true } });
  if (!sku) throw new UploadError("SKU bulunamadı.");
  const warnings: string[] = [];
  if (sku.driveFolderId) {
    try {
      const folder = await getFile(sku.driveFolderId, "id,name,parents,trashed");
      const sectionFolderId = sku.section.driveFolderId ?? (await ensureSectionFolder(sku.sectionId)).driveFolderId;
      if (!folder.parents?.includes(sectionFolderId)) {
        const oldParent = folder.parents?.[0];
        if (oldParent) await moveFile(folder.id, sectionFolderId, oldParent);
      }
      if (folder.name !== sku.code) await renameFile(folder.id, sku.code);
    } catch (err) {
      warnings.push(`SKU klasörü güncellenemedi: ${err instanceof SectionError || err instanceof DriveError ? err.message : "bilinmeyen hata"}`);
    }
  }
  const files = await syncDriveFileNames(skuId);
  return { renamed: files.renamed, warnings: [...warnings, ...files.warnings] };
}

/**
 * SKU'yu baska bolume tasir. Adimlar: (1) hedef bolum klasoru hazirlanir, (2) hedef bolumde YENI numara ayrilir (eski numara
 * yeniden kullanilmaz), (3) tek islemde: Sku (bolum, numara, kod, ad), dosya adlari ve uygulama ilanlari (bolum; baslik yalnizca
 * eski SKU koduna esitse; Etsy'de yayinda ve senkron olanlar "dirty") guncellenir, (4) Drive: klasor tasinir/adlandirilir,
 * dosyalar yeniden adlandirilir (hatalar uyari; "Drive adlarini guncelle" ile tekrar denenir). Iceri aktarilan ilanlara dokunulmaz.
 */
export async function moveSku(skuId: string, targetSectionId: string): Promise<{ oldCode: string; newCode: string; sectionId: string; warnings: string[] }> {
  const sku = await loadForMove(skuId);
  const target = await loadTarget(targetSectionId, sku.sectionId);
  if (sku.driveFolderId) {
    await assertConnected();
    if (!target.driveFolderId) {
      await ensureSectionFolder(target.id).catch((err) => {
        throw new UploadError(errorMessage(err, "Hedef bölümün Drive klasörü hazırlanamadı."));
      });
    }
  }
  const reserved = await reserveSkuNumber(target.id);
  const plan = await toPlan(sku, target.code, reserved.number);

  await prisma.$transaction([
    prisma.sku.update({ where: { id: sku.id }, data: { sectionId: target.id, number: reserved.number, code: plan.newCode, displayName: plan.newCode } }),
    ...plan.renames.map((r) => prisma.skuFile.update({ where: { id: r.skuFileId }, data: { fileName: r.to } })),
    ...plan.listings.updates.map((u) =>
      prisma.listing.update({
        where: { id: u.id },
        data: {
          sectionId: target.id,
          ...(u.newTitle ? { title: u.newTitle } : {}),
          ...(u.newSku ? { sku: u.newSku } : {}),
          ...(u.markDirty ? { syncStatus: "dirty" } : {}),
        },
      }),
    ),
    ...plan.mockupRenames.map((r) => prisma.generatedMockup.update({ where: { id: r.id }, data: { fileName: r.to } })),
  ]);

  const warnings: string[] = [];
  if (sku.driveFolderId) {
    try {
      const res = await syncSkuDrive(sku.id);
      warnings.push(...res.warnings);
      for (const r of plan.mockupRenames) {
        if (!r.driveFileId) continue;
        try {
          await renameFile(r.driveFileId, r.to);
        } catch (err) {
          warnings.push(`${r.to}: ${err instanceof DriveError ? err.message : "yeniden adlandırılamadı"}`);
        }
      }
    } catch (err) {
      warnings.push(`Drive güncellenemedi: ${errorMessage(err, "bilinmeyen hata")}`);
    }
  }
  return { oldCode: sku.code, newCode: plan.newCode, sectionId: target.id, warnings };
}

// Model sabit gorselleri (sunucu): Drive "Katalog gorselleri / <marka model>" klasorune tarayicidan dogrudan yukleme
// (hazirla -> PUT -> tamamla), ad degistirme (Drive'da da), sira, ilana ekle/ekleme, silme (Drive'da cope).
import "server-only";
import { categoryIdOfModels, ensureFeatureFolder } from "@/lib/drive/feature-folders";
import { prisma } from "@/lib/db";
import { DriveError, createResumableUpload, ensureFolderPath, getConnectionInfo, getUploadedFile, renameFile, trashFile } from "@/lib/drive";
import { UploadError, errorMessage as message } from "@/lib/uploads/core";
import { MAX_MODEL_MEDIA, MAX_MODEL_MEDIA_BYTES, MODEL_MEDIA_MIME, cleanTitle, isChartKind, mediaFileName, type ChartKind, type ModelMediaDTO } from "./media-core";

export { UploadError };

type Row = Awaited<ReturnType<typeof prisma.modelMedia.findFirstOrThrow>>;

const toDTO = (r: Row): ModelMediaDTO => ({
  id: r.id,
  title: r.title,
  fileName: r.fileName,
  source: r.source === "chart" ? "chart" : "upload",
  chartKind: isChartKind(r.chartKind) ? r.chartKind : null,
  mimeType: r.mimeType,
  sizeBytes: r.sizeBytes,
  width: r.width,
  height: r.height,
  include: r.include,
  status: r.status === "uploaded" ? "uploaded" : r.status === "failed" ? "failed" : "pending",
  rank: r.rank,
});

export async function listModelMedia(modelId: string): Promise<ModelMediaDTO[]> {
  const rows = await prisma.modelMedia.findMany({ where: { modelId }, orderBy: [{ rank: "asc" }, { createdAt: "asc" }] });
  return rows.map(toDTO);
}

async function modelInfo(modelId: string) {
  const m = await prisma.catalogModel.findUnique({ where: { id: modelId }, select: { id: true, code: true, name: true, brand: { select: { name: true } } } });
  if (!m) throw new UploadError("Model bulunamadı.");
  return { ...m, prefix: [m.brand.name, m.code || m.name].join(" "), folder: `${m.brand.name} ${m.code || m.name}`.trim().slice(0, 100) };
}

async function modelFolder(modelId: string): Promise<string> {
  if (!(await getConnectionInfo())) throw new UploadError("Google Drive bağlı değil. Ayarlar → Google Drive.");
  const m = await modelInfo(modelId);
  const root = await ensureFeatureFolder("catalog", await categoryIdOfModels([modelId]));
  return (await ensureFolderPath(root, m.folder)).id;
}

export type PrepareModelMediaInput = { modelId: string; title: string; mimeType: string; size: number; width?: number | null; height?: number | null; source: "upload" | "chart"; chartKind?: ChartKind | null };

/** Satir (pending) + Drive resumable oturumu. Dosya baytlari sunucudan gecmez. */
export async function prepareModelMedia(v: PrepareModelMediaInput, origin: string): Promise<{ id: string; fileName: string; uploadUrl: string }> {
  if (!(MODEL_MEDIA_MIME as readonly string[]).includes(v.mimeType)) throw new UploadError("Yalnızca PNG, JPG ya da WEBP.");
  if (v.size <= 0 || v.size > MAX_MODEL_MEDIA_BYTES) throw new UploadError("Dosya en fazla 20 MB olabilir.");
  const title = cleanTitle(v.title);
  if (!title) throw new UploadError("Görsele bir ad ver (ör. Size Chart).");
  const m = await modelInfo(v.modelId);
  const existing = await prisma.modelMedia.findMany({ where: { modelId: m.id }, select: { fileName: true, rank: true } });
  if (existing.length >= MAX_MODEL_MEDIA) throw new UploadError(`Bir modelde en fazla ${MAX_MODEL_MEDIA} sabit görsel olabilir.`);
  const folderId = await modelFolder(m.id);
  const fileName = mediaFileName(m.prefix, title, v.mimeType, existing.map((e) => e.fileName));
  const row = await prisma.modelMedia.create({
    data: {
      modelId: m.id,
      title,
      fileName,
      source: v.source,
      chartKind: v.source === "chart" && v.chartKind ? v.chartKind : null,
      mimeType: v.mimeType,
      sizeBytes: v.size,
      width: v.width ?? null,
      height: v.height ?? null,
      rank: Math.max(0, ...existing.map((e) => e.rank)) + 1,
    },
  });
  try {
    const { uploadUrl } = await createResumableUpload({ name: fileName, parentId: folderId, mimeType: v.mimeType, size: v.size, origin, allowedMimeTypes: MODEL_MEDIA_MIME });
    return { id: row.id, fileName, uploadUrl };
  } catch (err) {
    await prisma.modelMedia.deleteMany({ where: { id: row.id } });
    throw new UploadError(message(err, "Yükleme oturumu açılamadı."));
  }
}

/** Yuklenen dosyayi Drive'dan dogrular (klasor + boyut) ve satiri "uploaded" yapar. */
export async function completeModelMedia(id: string, driveFileId: string): Promise<ModelMediaDTO[]> {
  const row = await prisma.modelMedia.findUnique({ where: { id } });
  if (!row) throw new UploadError("Görsel kaydı bulunamadı.");
  const fail = async (msg: string): Promise<never> => {
    await prisma.modelMedia.updateMany({ where: { id, status: { not: "uploaded" } }, data: { status: "failed" } });
    throw new UploadError(msg);
  };
  if (!(row.status === "uploaded" && row.driveFileId === driveFileId)) {
    let meta;
    try {
      meta = await getUploadedFile(driveFileId);
    } catch (err) {
      return fail(message(err, "Yüklenen dosya doğrulanamadı."));
    }
    const folderId = await modelFolder(row.modelId);
    if (!meta.parents?.includes(folderId)) return fail("Dosya beklenen klasörde değil.");
    if (Number(meta.size) !== row.sizeBytes) return fail("Dosya boyutu beklenenle eşleşmiyor; yükleme eksik olabilir.");
    try {
      await prisma.modelMedia.update({ where: { id }, data: { status: "uploaded", driveFileId: meta.id } });
    } catch {
      return fail("Dosya kaydedilemedi.");
    }
  }
  return listModelMedia(row.modelId);
}

export async function failModelMedia(id: string): Promise<void> {
  await prisma.modelMedia.updateMany({ where: { id, status: { not: "uploaded" } }, data: { status: "failed" } });
}

/** Ad degistirir; dosya adi da yenilenir (Drive'da en iyi caba). */
export async function renameModelMedia(id: string, rawTitle: string): Promise<ModelMediaDTO[]> {
  const row = await prisma.modelMedia.findUnique({ where: { id } });
  if (!row) throw new UploadError("Görsel kaydı bulunamadı.");
  const title = cleanTitle(rawTitle);
  if (!title) throw new UploadError("Ad boş olamaz.");
  const m = await modelInfo(row.modelId);
  const others = await prisma.modelMedia.findMany({ where: { modelId: row.modelId, id: { not: id } }, select: { fileName: true } });
  const fileName = mediaFileName(m.prefix, title, row.mimeType, others.map((o) => o.fileName));
  await prisma.modelMedia.update({ where: { id }, data: { title, fileName } });
  if (row.driveFileId && fileName !== row.fileName) {
    try {
      await renameFile(row.driveFileId, fileName);
    } catch {
      // Drive adi sonra duzelir; ilanda kullanilan ad kayittaki addir.
    }
  }
  return listModelMedia(row.modelId);
}

export async function setModelMediaInclude(id: string, include: boolean): Promise<ModelMediaDTO[]> {
  const row = await prisma.modelMedia.update({ where: { id }, data: { include } });
  return listModelMedia(row.modelId);
}

export async function moveModelMedia(id: string, dir: "up" | "down"): Promise<ModelMediaDTO[]> {
  const row = await prisma.modelMedia.findUnique({ where: { id } });
  if (!row) throw new UploadError("Görsel kaydı bulunamadı.");
  const ids = (await listModelMedia(row.modelId)).map((m) => m.id);
  const i = ids.indexOf(id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i >= 0 && j >= 0 && j < ids.length) {
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await prisma.$transaction(ids.map((mid, k) => prisma.modelMedia.update({ where: { id: mid }, data: { rank: k + 1 } })));
  }
  return listModelMedia(row.modelId);
}

/** Siler: Drive dosyasi COPE tasinir (kalici silme yok), satir silinir. */
export async function deleteModelMedia(id: string): Promise<ModelMediaDTO[]> {
  const row = await prisma.modelMedia.findUnique({ where: { id } });
  if (!row) throw new UploadError("Görsel kaydı bulunamadı.");
  if (row.driveFileId) {
    try {
      await trashFile(row.driveFileId);
    } catch (err) {
      if (!(err instanceof DriveError && err.status === 404)) throw new UploadError(`Drive dosyası çöpe taşınamadı: ${message(err, "bilinmeyen hata")}`);
    }
  }
  await prisma.modelMedia.delete({ where: { id } });
  return listModelMedia(row.modelId);
}

export async function modelMediaFile(id: string): Promise<{ driveFileId: string; mimeType: string } | null> {
  const r = await prisma.modelMedia.findUnique({ where: { id }, select: { driveFileId: true, mimeType: true, status: true } });
  return r?.driveFileId && r.status === "uploaded" ? { driveFileId: r.driveFileId, mimeType: r.mimeType } : null;
}

/**
 * Ilana eklenecek model gorselleri (profilin modeli; cok modelli profilde birden cok model): yuklenmis ve "ilana ekle" acik
 * olanlar, model ve rank sirasiyla. Taslak gonderiminde profil sabit fotograflarindan SONRA gelir.
 */
export async function listingModelPhotos(modelIds: readonly string[], excluded: readonly string[] = []): Promise<{ id: string; fileName: string; driveFileId: string }[]> {
  if (modelIds.length === 0) return [];
  const rows = await prisma.modelMedia.findMany({
    where: { modelId: { in: [...modelIds] }, include: true, status: "uploaded", driveFileId: { not: null }, ...(excluded.length ? { id: { notIn: [...excluded] } } : {}) },
    orderBy: [{ rank: "asc" }, { createdAt: "asc" }],
  });
  const order = new Map(modelIds.map((id, i) => [id, i]));
  return rows
    .sort((a, b) => (order.get(a.modelId) ?? 0) - (order.get(b.modelId) ?? 0))
    .map((r) => ({ id: r.id, fileName: r.fileName, driveFileId: r.driveFileId! }));
}

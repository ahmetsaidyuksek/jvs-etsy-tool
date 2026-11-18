import "server-only";
import { prisma } from "@/lib/db";
import { DriveError, getConnectionInfo, getFile, moveFile, renameFile } from "@/lib/drive";
import { ensureSkuFolder } from "@/lib/sections/service";
import { UploadError, errorMessage as message } from "./core";
import { refreshSku } from "./designs";
import { IMPORT_IMAGE_MIME_TYPES, resolveNumbering } from "./import-plan";
import { designFileName, type DesignRole } from "./naming";

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,200}$/;

export type DesignImportInput = {
  skuId: string;
  files: { driveFileId: string; designNumber: number; role: DesignRole }[];
  moveIntoFolder: boolean;
};
export type DesignImportResult = { added: number; warnings: string[] };

/** Picker ile secilen tasarim dosyalarini SKU'ya baglar: SkuDesign/SkuFile satirlari + ad kurali + (istenirse) SKU klasorune tasima. */
export async function importDesignFiles(input: DesignImportInput): Promise<DesignImportResult> {
  if (!(await getConnectionInfo())) throw new UploadError("Google Drive bağlı değil. Ayarlar'dan bağlanın.");
  const sku = await prisma.sku.findUnique({
    where: { id: input.skuId },
    select: { id: true, code: true, designs: { select: { id: true, number: true, files: { select: { id: true, role: true, status: true } } } } },
  });
  if (!sku) throw new UploadError("SKU bulunamadı.");

  const existing = new Map<number, Set<DesignRole>>();
  for (const d of sku.designs) existing.set(d.number, new Set(d.files.filter((f) => f.status === "uploaded").map((f) => f.role as DesignRole)));
  const numbering = resolveNumbering(input.files, existing);
  if (!numbering.ok) throw new UploadError(numbering.error);

  // Once butun Drive dosyalarini dogrula (yarim kayit olmasin)
  const metas = [];
  for (const f of input.files) {
    if (!DRIVE_ID_RE.test(f.driveFileId)) throw new UploadError("Geçersiz Drive kimliği.");
    let meta;
    try {
      meta = await getFile(f.driveFileId, "id,name,mimeType,size,trashed,parents");
    } catch (err) {
      if (err instanceof DriveError && err.status === 404) throw new UploadError("Dosya Drive'da bulunamadı veya uygulamanın erişimi yok.");
      throw err;
    }
    if (meta.trashed) throw new UploadError(`"${meta.name}" Drive'da çöpte.`);
    if (!(IMPORT_IMAGE_MIME_TYPES as readonly string[]).includes(meta.mimeType ?? "")) throw new UploadError(`"${meta.name}" PNG/JPEG/WebP değil.`);
    if (await prisma.skuFile.findUnique({ where: { driveFileId: meta.id }, select: { id: true } })) {
      throw new UploadError(`"${meta.name}" zaten bir tasarıma bağlı.`);
    }
    metas.push(meta);
  }

  const folderId = input.moveIntoFolder ? (await ensureSkuFolder(sku.id)).driveFolderId : null;
  const warnings: string[] = [];
  const designIds = new Map(sku.designs.map((d) => [d.number, d.id]));
  let added = 0;

  for (const [i, f] of input.files.entries()) {
    const meta = metas[i];
    const number = numbering.finalNumbers[i];
    const fileName = designFileName(sku.code, number, f.role, EXT[meta.mimeType!] ?? "png");
    let designId = designIds.get(number);
    if (!designId) {
      const d = await prisma.skuDesign.create({
        data: { skuId: sku.id, number, inkTone: "any", originalName: f.role === "front" ? meta.name.slice(0, 255) : null },
      });
      designId = d.id;
      designIds.set(number, d.id);
    }
    const data = {
      skuId: sku.id,
      designId,
      role: f.role,
      fileName,
      originalName: meta.name.slice(0, 255),
      mimeType: meta.mimeType!,
      sizeBytes: Number(meta.size ?? 0) || 1,
      driveFileId: meta.id,
      status: "uploaded",
    };
    // Ayni (tasarim, rol) icin basarisiz/bekleyen kayit varsa onu yeniden kullan
    const prev = await prisma.skuFile.findUnique({ where: { designId_role: { designId, role: f.role } }, select: { id: true } });
    if (prev) await prisma.skuFile.update({ where: { id: prev.id }, data });
    else await prisma.skuFile.create({ data });
    added++;
    try {
      if (meta.name !== fileName) await renameFile(meta.id, fileName);
    } catch (err) {
      warnings.push(`"${meta.name}" Drive'da yeniden adlandırılamadı: ${message(err, "hata")}`);
    }
    if (folderId && !meta.parents?.includes(folderId)) {
      try {
        const old = meta.parents?.[0];
        if (!old) throw new UploadError("mevcut klasör bilinmiyor");
        await moveFile(meta.id, folderId, old);
      } catch (err) {
        warnings.push(`"${fileName}" SKU klasörüne taşınamadı: ${message(err, "hata")}`);
      }
    }
  }
  await refreshSku(sku.id);
  return { added, warnings };
}

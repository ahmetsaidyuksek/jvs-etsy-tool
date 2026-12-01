import "server-only";
import { prisma } from "@/lib/db";
import { isPerson } from "@/lib/mockups/persons";
import { DriveError, renameFile, trashFile } from "@/lib/drive";
import { INK_TONES, type InkTone } from "@/lib/profiles/types";
import { UploadError, errorMessage, mapLimit } from "./core";
import { deriveSkuTone, designFileName, extensionOf, type DesignRole } from "./naming";

const NUMBER_OFFSET = 100_000;

function asTone(v: string): InkTone {
  return (INK_TONES as readonly string[]).includes(v) ? (v as InkTone) : "any";
}

/**
 * SKU'nun türev alanlarını yeniden hesaplar: inkTone (hepsi aynıysa o ton, karışıksa "any") ve
 * status (her tasarımın ön dosyası yüklendiyse "ready").
 */
export async function refreshSku(skuId: string): Promise<{ inkTone: InkTone; status: "draft" | "ready" }> {
  const designs = await prisma.skuDesign.findMany({
    where: { skuId },
    select: { inkTone: true, files: { select: { role: true, status: true } } },
  });
  const inkTone = deriveSkuTone(designs.map((d) => asTone(d.inkTone)));
  const status = designs.length > 0 && designs.every((d) => d.files.some((f) => f.role === "front" && f.status === "uploaded")) ? "ready" : "draft";
  await prisma.sku.updateMany({ where: { id: skuId }, data: { inkTone, status } });
  return { inkTone, status };
}

/**
 * Drive'daki dosya adlarini veritabanindaki adlarla esitler (veritabani esas alinir).
 * Ornek: eski duzende yuklenmis "CHR-0001_front.png" -> "CHR-0001 - 1.png".
 */
export async function syncDriveFileNames(skuId: string): Promise<{ renamed: number; warnings: string[] }> {
  const files = await prisma.skuFile.findMany({
    where: { skuId, status: "uploaded", driveFileId: { not: null } },
    select: { driveFileId: true, fileName: true },
  });
  const warnings: string[] = [];
  let renamed = 0;
  for (const f of files) {
    try {
      await renameFile(f.driveFileId!, f.fileName);
      renamed++;
    } catch (err) {
      warnings.push(`${f.fileName}: ${err instanceof DriveError ? err.message : "yeniden adlandırılamadı"}`);
    }
  }
  return { renamed, warnings };
}

/** Tasarimin kisisini kaydeder (aile/cift/gelin/grup mockup'lari kutulari kisiye gore doldurur). */
export async function setDesignPerson(designId: string, person: string): Promise<{ skuId: string }> {
  const d = await prisma.skuDesign.findUnique({ where: { id: designId }, select: { skuId: true } });
  if (!d) throw new UploadError("Tasarım bulunamadı.");
  await prisma.skuDesign.update({ where: { id: designId }, data: { person: isPerson(person) ? person : "" } });
  return { skuId: d.skuId };
}

export async function setDesignTone(designId: string, tone: InkTone): Promise<{ skuId: string }> {
  const d = await prisma.skuDesign.findUnique({ where: { id: designId }, select: { skuId: true } });
  if (!d) throw new UploadError("Tasarım bulunamadı.");
  await prisma.skuDesign.update({ where: { id: designId }, data: { inkTone: tone } });
  await refreshSku(d.skuId);
  return { skuId: d.skuId };
}

type NumberedDesign = {
  id: string;
  number: number;
  files: { id: string; role: string; fileName: string; driveFileId: string | null }[];
};

/**
 * Tasarımları verilen sırayla 1..N olarak numaralar ve dosya adlarını günceller. Veritabanı gerçek kaynaktır:
 * önce numaralar/adlar DB'de değişir, sonra Drive dosyaları yeniden adlandırılır. Adlar çakışmasın diye değişen
 * dosyalar önce geçici bir ada, sonra son adına taşınır. Drive hataları uyarı olarak döner.
 */
export async function applyNumbering(skuCode: string, ordered: NumberedDesign[]): Promise<string[]> {
  const dbOps = [];
  const renames: { skuFileId: string; driveFileId: string; tmp: string; to: string }[] = [];
  const nameChanges = new Map<string, string>();
  ordered.forEach((d, i) => {
    for (const f of d.files) {
      const to = designFileName(skuCode, i + 1, f.role as DesignRole, extensionOf(f.fileName));
      if (to !== f.fileName) {
        nameChanges.set(f.id, to);
        if (f.driveFileId) {
          const ext = extensionOf(f.fileName);
          renames.push({ skuFileId: f.id, driveFileId: f.driveFileId, tmp: `~tmp-${f.id}${ext ? `.${ext}` : ""}`, to });
        }
      }
    }
  });
  // Numara çakışmasını önlemek için önce ofsetle, sonra son değerlere.
  const changed = ordered.map((d, i) => ({ d, n: i + 1 })).filter((x) => x.d.number !== x.n);
  for (const { d } of changed) dbOps.push(prisma.skuDesign.update({ where: { id: d.id }, data: { number: d.number + NUMBER_OFFSET } }));
  for (const { d, n } of changed) dbOps.push(prisma.skuDesign.update({ where: { id: d.id }, data: { number: n } }));
  for (const [id, fileName] of nameChanges) dbOps.push(prisma.skuFile.update({ where: { id }, data: { fileName } }));
  if (dbOps.length > 0) await prisma.$transaction(dbOps);

  const warnings: string[] = [];
  const stage1 = await mapLimit(renames, 4, async (r) => {
    try {
      await renameFile(r.driveFileId, r.tmp);
      return true;
    } catch (err) {
      warnings.push(`"${r.to}" Drive'da yeniden adlandırılamadı: ${errorMessage(err, "bilinmeyen hata")}`);
      return false;
    }
  });
  await mapLimit(
    renames.filter((_, i) => stage1[i]),
    4,
    async (r) => {
      try {
        await renameFile(r.driveFileId, r.to);
      } catch (err) {
        warnings.push(`"${r.to}" Drive'da son adına taşınamadı (geçici adda kaldı): ${errorMessage(err, "bilinmeyen hata")}`);
      }
    },
  );
  return warnings;
}

async function loadDesigns(skuId: string) {
  const sku = await prisma.sku.findUnique({
    where: { id: skuId },
    include: {
      _count: { select: { listings: true } },
      designs: { orderBy: { number: "asc" }, include: { files: { select: { id: true, role: true, fileName: true, driveFileId: true } } } },
    },
  });
  if (!sku) throw new UploadError("SKU bulunamadı.");
  return sku;
}

/** Tasarımları yeni sıraya koyar (id listesi tam ve tekrarsız olmalı); numaraları ve Drive adlarını günceller. */
export async function reorderDesigns(skuId: string, orderedIds: string[]): Promise<{ warnings: string[] }> {
  const sku = await loadDesigns(skuId);
  const known = new Set(sku.designs.map((d) => d.id));
  if (orderedIds.length !== known.size || new Set(orderedIds).size !== orderedIds.length || !orderedIds.every((id) => known.has(id))) {
    throw new UploadError("Tasarım listesi güncel değil; sayfayı yenileyin.");
  }
  const byId = new Map(sku.designs.map((d) => [d.id, d]));
  const warnings = await applyNumbering(sku.code, orderedIds.map((id) => byId.get(id)!));
  return { warnings };
}

/** Tasarımı siler: Drive dosyaları çöpe taşınır, kalanlar 1..N yeniden numaralanır ve adlandırılır. */
export async function deleteDesign(designId: string): Promise<{ skuId: string; warnings: string[] }> {
  const found = await prisma.skuDesign.findUnique({ where: { id: designId }, select: { skuId: true } });
  if (!found) throw new UploadError("Tasarım bulunamadı.");
  const sku = await loadDesigns(found.skuId);
  if (sku._count.listings > 0) throw new UploadError("Bu SKU'nun ilanı var; tasarım silinemez.");
  if (sku.designs.length <= 1) throw new UploadError("SKU'nun son tasarımı silinemez; SKU'yu silin.");
  const target = sku.designs.find((d) => d.id === designId);
  if (!target) throw new UploadError("Tasarım bulunamadı.");

  for (const f of target.files) {
    if (!f.driveFileId) continue;
    try {
      await trashFile(f.driveFileId);
    } catch (err) {
      if (!(err instanceof DriveError && err.status === 404)) {
        throw new UploadError(`Drive dosyası çöpe taşınamadı: ${errorMessage(err, "bilinmeyen hata")}`);
      }
    }
  }
  await prisma.skuDesign.delete({ where: { id: designId } });
  const warnings = await applyNumbering(
    sku.code,
    sku.designs.filter((d) => d.id !== designId),
  );
  await refreshSku(sku.id);
  return { skuId: sku.id, warnings };
}

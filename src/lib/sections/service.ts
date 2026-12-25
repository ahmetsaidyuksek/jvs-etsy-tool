import {templateParent} from "@/lib/drive/template-routing";
import "server-only";
import { prisma, platformPrisma } from "@/lib/db";
import { getBusinessScope } from "@/lib/business-scope";
import { DriveError, ensureFolderPath, driveLinked, renameFile, trashFile } from "@/lib/drive";
import { SECTION_CODE_RE, formatSkuCode, nextFreeSkuNumber, pickFreeSkuNumbers, suggestSectionCode } from "./code";
import { sectionCodeSchema, sectionNameSchema, type ReservedSku } from "./types";
import { ensureDesignsFolder } from "@/lib/drive/feature-folders";

/** Kullaniciya gosterilebilecek Turkce hata. */
export class SectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SectionError";
  }
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "P2002";
}

function driveMessage(err: unknown): string {
  return err instanceof DriveError ? err.message : "Google Drive operation failed.";
}

async function driveConnected(): Promise<boolean> {
  return await driveLinked();
}

function parseName(name: string): string {
  const r = sectionNameSchema.safeParse(name);
  if (!r.success) throw new SectionError(r.error.issues[0]?.message ?? "Invalid section name.");
  return r.data;
}

function parseCode(code: string): string {
  const r = sectionCodeSchema.safeParse(code);
  if (!r.success) throw new SectionError(r.error.issues[0]?.message ?? "Invalid code.");
  return r.data;
}

/** "<alan>/Designs/<Bölüm adı>" klasörünü bulur/oluşturur ve kimliğini bölüme yazar. Hata fırlatabilir. */
export async function ensureSectionFolder(sectionId: string): Promise<{ driveFolderId: string }> {
  const section = await prisma.section.findUnique({ where: { id: sectionId } });
  if (!section) throw new SectionError("Section not found.");
  if(section.driveFolderId)return {driveFolderId:section.driveFolderId};
  if (!(await driveConnected())) throw new SectionError("Connect Google Drive in Settings.");
  try {
    const designs = await ensureDesignsFolder();
    const folder = await ensureFolderPath(designs, section.name);
    await prisma.section.update({ where: { id: section.id }, data: { driveFolderId: folder.id } });
    return { driveFolderId: folder.id };
  } catch (err) {
    if (err instanceof DriveError) throw new SectionError(err.message);
    throw err;
  }
}

/** Bağlıysa Drive klasörünü oluşturur; başarısızlıkta uyarı metni döndürür (bölüm korunur). */
async function tryCreateFolder(sectionId: string): Promise<string | null> {
  if (!(await driveConnected())) {
    return "Drive is disconnected. Select Create folder after connecting.";
  }
  try {
    await ensureSectionFolder(sectionId);
    return null;
  } catch (err) {
    return `Could not create Drive folder: ${err instanceof Error ? err.message : driveMessage(err)}`;
  }
}

export type CreateSectionResult = { id: string; name: string; code: string; warning: string | null };

export async function createSection(input: { name: string; code?: string; categoryId?: string | null }): Promise<CreateSectionResult> {
  const name = parseName(input.name);
  let code: string;
  if (input.code && input.code.trim()) {
    code = parseCode(input.code);
  } else {
    const existing = await platformPrisma.section.findMany({where:{workspaceId:(await getBusinessScope()).workspaceId}, select: { code: true } });
    code = suggestSectionCode(
      name,
      existing.map((s) => s.code),
    );
  }
  if (!SECTION_CODE_RE.test(code)) throw new SectionError("Use 2–6 characters (A–Z, 0–9).");

  const clash = await prisma.section.findFirst({
    where: { OR: [{ name }, { code }] },
    select: { name: true, code: true },
  });
  if (clash) {
    throw new SectionError(clash.code === code ? `Code "${code}" is in use.` : `Section "${name}" already exists.`);
  }

  let created;
  try {
    const last = await prisma.section.aggregate({ _max: { sortOrder: true } });
    created = await prisma.section.create({ data: { name, code, categoryId: input.categoryId || null, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
  } catch (err) {
    if (isUniqueViolation(err)) throw new SectionError("Name or code already taken.");
    throw err;
  }
  const warning = await tryCreateFolder(created.id);
  return { id: created.id, name: created.name, code: created.code, warning };
}

/** Bölümü yeniden adlandırır (Drive klasörü en iyi çabayla). Kod yalnızca ilk SKU'dan önce değişebilir. */
export async function renameSection(id: string, name: string, code?: string): Promise<{ warning: string | null }> {
  const section = await prisma.section.findUnique({ where: { id } });
  if (!section) throw new SectionError("Section not found.");
  const newName = parseName(name);
  let newCode = section.code;
  if (code !== undefined && code.trim() && parseCode(code) !== section.code) {
    const skuCount = await prisma.sku.count({ where: { sectionId: id } });
    if (skuCount > 0) throw new SectionError("Codes can change only in sections without SKUs.");
    newCode = parseCode(code);
  }
  try {
    await prisma.section.update({ where: { id }, data: { name: newName, code: newCode } });
  } catch (err) {
    if (isUniqueViolation(err)) throw new SectionError("Another section uses that name or code.");
    throw err;
  }
  let warning: string | null = null;
  if (section.driveFolderId && newName !== section.name) {
    try {
      await renameFile(section.driveFolderId, newName);
    } catch (err) {
      warning = `Section renamed but Drive folder update failed: ${driveMessage(err)}`;
    }
  }
  return { warning };
}

/** Yalnızca SKU'su olmayan bölüm silinir; Drive klasörü çöpe taşınır (kalıcı silme yok). */
export async function deleteSection(id: string): Promise<{ warning: string | null }> {
  const section = await prisma.section.findUnique({ where: { id }, include: { _count: { select: { skus: true } } } });
  if (!section) throw new SectionError("Section not found.");
  if (section._count.skus > 0) throw new SectionError("Remove the SKUs before deleting this section.");
  await prisma.section.delete({ where: { id } });
  let warning: string | null = null;
  if (section.driveFolderId) {
    try {
      await trashFile(section.driveFolderId);
    } catch (err) {
      warning = `Section deleted but Drive folder could not be trashed: ${driveMessage(err)}`;
    }
  }
  return { warning };
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Bölümün kodu ve şu an kullanılan SKU numaraları (işlem içinde). */
async function sectionNumbers(tx: Tx, sectionId: string): Promise<{ code: string; used: number[] }> {
  const section = await tx.section.findUnique({ where: { id: sectionId }, select: { code: true } });
  if (!section) throw new SectionError("Section not found.");
  const rows = await tx.sku.findMany({ where: { sectionId }, select: { number: true } });
  return { code: section.code, used: rows.map((r) => r.number) };
}

/** Aynı numarayı eş zamanlı iki istek seçerse (benzersizlik ihlali) birkaç kez yeniden dener. */
async function withNumberRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt < 4 && isUniqueViolation(err)) continue;
      throw err;
    }
  }
}

/**
 * Bir bölüm için `count` adet SKU ayırır. Numaralar önce silinmiş SKU'ların bıraktığı boşluklardan,
 * sonra en büyük numaranın devamından verilir (bölüm boşsa 1'den). Örn. 1-10 var ve 7 silinmişse: 7, 11, 12…
 * Bölüm + numara benzersizdir; eş zamanlı çakışmada işlem yeniden denenir.
 */
export async function reserveSkus(sectionId: string, count: number): Promise<ReservedSku[]> {
  if (!Number.isInteger(count) || count < 1 || count > 500) throw new SectionError("Reserve 1–500 SKUs at once.");
  return withNumberRetry(() =>
    prisma.$transaction(async (tx) => {
      const { code: sectionCode, used } = await sectionNumbers(tx, sectionId);
      const numbers = pickFreeSkuNumbers(used, count);
      const out: ReservedSku[] = [];
      for (const number of numbers) {
        const code = formatSkuCode(sectionCode, number);
        // Görünen ad her zaman SKU kodudur; ton tasarımlardan türetilir (başlangıçta "any").
        const row = await tx.sku.create({ data: { sectionId, number, code, displayName: code, inkTone: "any" } });
        out.push({ id: row.id, sectionId, number, code, displayName: row.displayName });
      }
      // Bilgi amaçlı: en büyük numaranın bir fazlası (gösterimde ilk boş numara hesaplanır).
      await tx.section.update({ where: { id: sectionId }, data: { nextSkuNumber: Math.max(...used, ...numbers) + 1 } });
      return out;
    }),
  );
}

/** `<bölüm klasörü>/<SKU kodu>` klasörünü bulur/oluşturur ve SKU'ya yazar. */
export async function ensureSkuFolder(skuId: string): Promise<{ driveFolderId: string }> {
  const sku = await prisma.sku.findUnique({ where: { id: skuId }, include: { section: true } });
  if (!sku) throw new SectionError("SKU not found.");
  if (sku.driveFolderId) return { driveFolderId: sku.driveFolderId };
  try {
    // Never bind a shared grouping level to a deletable section or SKU.
    const routed=await templateParent({file_type:"Designs",section:sku.section.name,categoryId:sku.section.categoryId,sectionFolderId:sku.section.driveFolderId,
      leaf:{id:sku.id,name:sku.code}});
    const id=routed??(await ensureFolderPath(sku.section.driveFolderId??(await ensureSectionFolder(sku.sectionId)).driveFolderId,sku.code)).id;
    await prisma.sku.update({ where: { id: sku.id }, data: { driveFolderId: id } });
    return { driveFolderId: id };
  } catch (err) {
    if (err instanceof DriveError) throw new SectionError(err.message);
    throw err;
  }
}

/**
 * Bir bölümde sıradaki boş SKU numarasını bulur (satır oluşturmaz): önce boşluklar, sonra en büyüğün devamı.
 * Var olan bir SKU'yu başka bölüme taşırken yeni kodu bu belirler; asıl satır güncellemesi çakışırsa
 * (bölüm + numara benzersiz) çağıran işlem hata verir ve kullanıcı yeniden dener.
 */
export async function reserveSkuNumber(sectionId: string): Promise<{ number: number; code: string; sectionCode: string }> {
  return prisma.$transaction(async (tx) => {
    const { code: sectionCode, used } = await sectionNumbers(tx, sectionId);
    const number = nextFreeSkuNumber(used);
    await tx.section.update({ where: { id: sectionId }, data: { nextSkuNumber: Math.max(number, ...used) + 1 } });
    return { number, code: formatSkuCode(sectionCode, number), sectionCode };
  });
}

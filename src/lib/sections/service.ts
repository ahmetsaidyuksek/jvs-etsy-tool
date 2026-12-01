import "server-only";
import { prisma } from "@/lib/db";
import { DriveError, ensureFolderPath, getConnectionInfo, renameFile, trashFile } from "@/lib/drive";
import { getEtsy } from "@/lib/etsy";
import type { EtsyApi } from "@/lib/etsy/client";
import { SECTION_CODE_RE, SECTION_NAME_MAX, formatSkuCode, nextFreeSkuNumber, pickFreeSkuNumbers, suggestSectionCode } from "./code";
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
  return err instanceof DriveError ? err.message : "Google Drive işlemi başarısız oldu.";
}

async function driveConnected(): Promise<boolean> {
  return (await getConnectionInfo()) !== null;
}

function parseName(name: string): string {
  const r = sectionNameSchema.safeParse(name);
  if (!r.success) throw new SectionError(r.error.issues[0]?.message ?? "Geçersiz bölüm adı.");
  return r.data;
}

function parseCode(code: string): string {
  const r = sectionCodeSchema.safeParse(code);
  if (!r.success) throw new SectionError(r.error.issues[0]?.message ?? "Geçersiz kod.");
  return r.data;
}

/** "JVS - Listing Tool/<Ana tür>/Designs/<Bölüm adı>" klasörünü bulur/oluşturur ve kimliğini bölüme yazar. Hata fırlatabilir. */
export async function ensureSectionFolder(sectionId: string): Promise<{ driveFolderId: string }> {
  const section = await prisma.section.findUnique({ where: { id: sectionId } });
  if (!section) throw new SectionError("Bölüm bulunamadı.");
  if (!(await driveConnected())) throw new SectionError("Google Drive bağlı değil. Ayarlar'dan bağlanın.");
  try {
    const designs = await ensureDesignsFolder(section.categoryId);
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
    return "Google Drive bağlı değil; klasör oluşturulmadı. Bağlandıktan sonra 'Klasör oluştur' ile ekleyebilirsiniz.";
  }
  try {
    await ensureSectionFolder(sectionId);
    return null;
  } catch (err) {
    return `Drive klasörü oluşturulamadı: ${err instanceof Error ? err.message : driveMessage(err)}`;
  }
}

export type CreateSectionResult = { id: string; name: string; code: string; warning: string | null };

export async function createSection(input: { name: string; code?: string; categoryId?: string | null }): Promise<CreateSectionResult> {
  const name = parseName(input.name);
  let code: string;
  if (input.code && input.code.trim()) {
    code = parseCode(input.code);
  } else {
    const existing = await prisma.section.findMany({ select: { code: true } });
    code = suggestSectionCode(
      name,
      existing.map((s) => s.code),
    );
  }
  if (!SECTION_CODE_RE.test(code)) throw new SectionError("Kod 2-6 karakter olmalı (A-Z, 0-9).");

  const clash = await prisma.section.findFirst({
    where: { OR: [{ name }, { code }] },
    select: { name: true, code: true },
  });
  if (clash) {
    throw new SectionError(clash.code === code ? `"${code}" kodu zaten kullanılıyor.` : `"${name}" adlı bölüm zaten var.`);
  }

  let created;
  try {
    const last = await prisma.section.aggregate({ _max: { sortOrder: true } });
    created = await prisma.section.create({ data: { name, code, categoryId: input.categoryId || null, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
  } catch (err) {
    if (isUniqueViolation(err)) throw new SectionError("Bu ad veya kod zaten kullanılıyor.");
    throw err;
  }
  const warning = await tryCreateFolder(created.id);
  return { id: created.id, name: created.name, code: created.code, warning };
}

/** Bölümü yeniden adlandırır (Drive klasörü en iyi çabayla). Kod yalnızca ilk SKU'dan önce değişebilir. */
export async function renameSection(id: string, name: string, code?: string): Promise<{ warning: string | null }> {
  const section = await prisma.section.findUnique({ where: { id } });
  if (!section) throw new SectionError("Bölüm bulunamadı.");
  const newName = parseName(name);
  let newCode = section.code;
  if (code !== undefined && code.trim() && parseCode(code) !== section.code) {
    const skuCount = await prisma.sku.count({ where: { sectionId: id } });
    if (skuCount > 0) throw new SectionError("Kod yalnızca bölümde SKU yokken değiştirilebilir.");
    newCode = parseCode(code);
  }
  try {
    await prisma.section.update({ where: { id }, data: { name: newName, code: newCode } });
  } catch (err) {
    if (isUniqueViolation(err)) throw new SectionError("Bu ad veya kod başka bir bölümde kullanılıyor.");
    throw err;
  }
  let warning: string | null = null;
  if (section.driveFolderId && newName !== section.name) {
    try {
      await renameFile(section.driveFolderId, newName);
    } catch (err) {
      warning = `Bölüm yeniden adlandırıldı ancak Drive klasörü güncellenemedi: ${driveMessage(err)}`;
    }
  }
  return { warning };
}

/** Yalnızca SKU'su olmayan bölüm silinir; Drive klasörü çöpe taşınır (kalıcı silme yok). */
export async function deleteSection(id: string): Promise<{ warning: string | null }> {
  const section = await prisma.section.findUnique({ where: { id }, include: { _count: { select: { skus: true } } } });
  if (!section) throw new SectionError("Bölüm bulunamadı.");
  if (section._count.skus > 0) throw new SectionError("Bölümde tasarım (SKU) var; bölüm silinemez.");
  await prisma.section.delete({ where: { id } });
  let warning: string | null = null;
  if (section.driveFolderId) {
    try {
      await trashFile(section.driveFolderId);
    } catch (err) {
      warning = `Bölüm silindi ancak Drive klasörü çöpe taşınamadı: ${driveMessage(err)}`;
    }
  }
  return { warning };
}

export type SyncSectionsResult = {
  linked: number;
  created: number;
  localOnly: number;
  /** Zaten Etsy kimliğiyle eşli olanlar */
  unchanged: number;
  warnings: string[];
};

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Etsy bölümlerini OKUR (yalnızca GET) ve yerel bölümlerle eşler: önce etsySectionId, sonra büyük/küçük
 * harf duyarsız başlık. Eşleşmeyen Etsy bölümü yerel bölüm olarak oluşturulur. Etsy'ye hiçbir şey yazılmaz.
 */
export async function syncSectionsFromEtsy(): Promise<SyncSectionsResult> {
  return syncSectionsFromEtsyWith(await getEtsy());
}

/** syncSectionsFromEtsy'nin istemci enjekte edilebilen hali (testler icin). Yalnizca GET kullanir. */
export async function syncSectionsFromEtsyWith(api: EtsyApi): Promise<SyncSectionsResult> {
  const remote = await api.getShopSections();
  const result: SyncSectionsResult = { linked: 0, created: 0, localOnly: 0, unchanged: 0, warnings: [] };

  const local = await prisma.section.findMany();
  const byEtsyId = new Map(local.filter((s) => s.etsySectionId).map((s) => [s.etsySectionId!, s]));
  const byTitle = new Map(local.filter((s) => !s.etsySectionId).map((s) => [norm(s.name), s]));
  const codes = new Set(local.map((s) => s.code));

  for (const r of remote) {
    const etsyId = String(r.shop_section_id);
    const title = (r.title ?? "").trim();
    if (byEtsyId.has(etsyId)) {
      result.unchanged++;
      continue;
    }
    const match = byTitle.get(norm(title));
    if (match) {
      // Magazadaki bolumle eslesen yerel bolum de "imported" olur: Etsy'deki bolum degistirilemez/silinemez.
      await prisma.section.update({ where: { id: match.id }, data: { etsySectionId: etsyId, origin: "imported" } });
      byTitle.delete(norm(title));
      result.linked++;
      continue;
    }
    if (!title) continue;
    const name = title.slice(0, SECTION_NAME_MAX);
    const code = suggestSectionCode(name, codes);
    codes.add(code);
    try {
      const last = await prisma.section.aggregate({ _max: { sortOrder: true } });
      const created = await prisma.section.create({
        data: { name, code, etsySectionId: etsyId, origin: "imported", sortOrder: (last._max.sortOrder ?? -1) + 1 },
      });
      result.created++;
      const warning = await tryCreateFolder(created.id);
      if (warning) result.warnings.push(`${name}: ${warning}`);
    } catch (err) {
      if (isUniqueViolation(err)) result.warnings.push(`"${name}" oluşturulamadı: ad veya kod çakışıyor.`);
      else throw err;
    }
  }

  result.localOnly = await prisma.section.count({ where: { etsySectionId: null } });
  return result;
}

/** Yerel bolumu mevcut bir Etsy bolumune baglar; bolum "imported" olur (Etsy'de degistirilemez). Yalnizca henuz bagsiz bolumde calisir. */
export async function linkSectionToEtsy(sectionId: string, etsySectionId: string): Promise<boolean> {
  const res = await prisma.section.updateMany({
    where: { id: sectionId, etsySectionId: null },
    data: { etsySectionId, origin: "imported" },
  });
  return res.count === 1;
}

/** Etsy'de olup yerelde olmayan bolumden yerel "imported" bolum olusturur (+ Drive klasoru en iyi cabayla). */
export async function createImportedSectionFromEtsy(
  etsySectionId: string,
  title: string,
): Promise<{ id: string; warning: string | null }> {
  const name = title.trim().slice(0, SECTION_NAME_MAX);
  const existing = await prisma.section.findMany({ select: { code: true } });
  const code = suggestSectionCode(
    name,
    existing.map((s) => s.code),
  );
  try {
    const last = await prisma.section.aggregate({ _max: { sortOrder: true } });
    const created = await prisma.section.create({
      data: { name, code, etsySectionId, origin: "imported", sortOrder: (last._max.sortOrder ?? -1) + 1 },
    });
    return { id: created.id, warning: await tryCreateFolder(created.id) };
  } catch (err) {
    if (isUniqueViolation(err)) throw new SectionError(`"${name}" oluşturulamadı: ad veya kod çakışıyor.`);
    throw err;
  }
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Bölümün kodu ve şu an kullanılan SKU numaraları (işlem içinde). */
async function sectionNumbers(tx: Tx, sectionId: string): Promise<{ code: string; used: number[] }> {
  const section = await tx.section.findUnique({ where: { id: sectionId }, select: { code: true } });
  if (!section) throw new SectionError("Bölüm bulunamadı.");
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
  if (!Number.isInteger(count) || count < 1 || count > 500) throw new SectionError("Bir seferde 1-500 SKU ayrılabilir.");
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
  if (!sku) throw new SectionError("SKU bulunamadı.");
  if (sku.driveFolderId) return { driveFolderId: sku.driveFolderId };
  const sectionFolderId = sku.section.driveFolderId ?? (await ensureSectionFolder(sku.sectionId)).driveFolderId;
  try {
    const folder = await ensureFolderPath(sectionFolderId, sku.code);
    await prisma.sku.update({ where: { id: sku.id }, data: { driveFolderId: folder.id } });
    return { driveFolderId: folder.id };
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

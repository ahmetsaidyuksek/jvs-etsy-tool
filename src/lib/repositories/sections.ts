import "server-only";
import { prisma } from "@/lib/db";
import { formatSkuCode, pickFreeSkuNumbers } from "@/lib/sections/code";
import type { SectionListItem } from "@/lib/sections/types";
import { parseTagSet } from "@/lib/tags/library";

/** Silinmiş SKU boşlukları önce: sıradaki numara/kod ve sonraki boş numaralar. */
function nextNumbers(sectionCode: string, skus: { number: number }[]) {
  const free = pickFreeSkuNumbers(skus.map((k) => k.number), 300);
  return { nextSkuNumber: free[0], nextSkuCode: formatSkuCode(sectionCode, free[0]), freeSkuNumbers: free };
}

export async function listSections(): Promise<SectionListItem[]> {
  const rows = await prisma.section.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { skus: true } }, skus: { select: { number: true } } },
  });
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    code: s.code,
    isActive: s.isActive,
    skuCount: s._count.skus,
    ...nextNumbers(s.code, s.skus),
    etsySectionId: s.etsySectionId,
    origin: s.origin === "imported" ? "imported" : "app",
    driveFolderId: s.driveFolderId,
    tags: parseTagSet(s.tags),
  }));
}

export async function getSection(id: string): Promise<SectionListItem | null> {
  const s = await prisma.section.findUnique({ where: { id }, include: { _count: { select: { skus: true } }, skus: { select: { number: true } } } });
  if (!s) return null;
  return {
    id: s.id,
    name: s.name,
    code: s.code,
    isActive: s.isActive,
    skuCount: s._count.skus,
    ...nextNumbers(s.code, s.skus),
    etsySectionId: s.etsySectionId,
    origin: s.origin === "imported" ? "imported" : "app",
    driveFolderId: s.driveFolderId,
    tags: parseTagSet(s.tags),
  };
}

export async function listSectionCodes(): Promise<string[]> {
  return (await prisma.section.findMany({ select: { code: true } })).map((s) => s.code);
}

/**
 * Etsy'de uygulamanin olusturdugu bolumu yerele baglar. YALNIZCA Etsy'ye bolum olusturan kod cagirir
 * (etsySectionId sunucu-sahiplidir). Yalnizca origin "app" ve etsySectionId henuz bos olan bolumde calisir.
 */
export async function recordEtsySectionCreated(sectionId: string, etsySectionId: string | number): Promise<void> {
  const etsyId = String(etsySectionId).trim();
  if (!/^[1-9][0-9]{0,18}$/.test(etsyId)) throw new Error("Geçersiz Etsy bölüm kimliği.");
  const res = await prisma.section.updateMany({
    where: { id: sectionId, origin: "app", etsySectionId: null },
    data: { etsySectionId: etsyId, etsyCreatedAt: new Date() },
  });
  if (res.count !== 1) {
    throw new Error("Etsy bölüm kimliği yazılamadı: bölüm yok, içe aktarılmış ya da zaten bir Etsy bölümüne bağlı.");
  }
}

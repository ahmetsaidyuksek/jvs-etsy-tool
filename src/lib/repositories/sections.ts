import "server-only";
import { prisma } from "@/lib/db";
import { formatSkuCode } from "@/lib/sections/code";
import type { SectionListItem } from "@/lib/sections/types";

export async function listSections(): Promise<SectionListItem[]> {
  const rows = await prisma.section.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { skus: true } } },
  });
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    code: s.code,
    isActive: s.isActive,
    skuCount: s._count.skus,
    nextSkuCode: formatSkuCode(s.code, s.nextSkuNumber),
    nextSkuNumber: s.nextSkuNumber,
    etsySectionId: s.etsySectionId,
    driveFolderId: s.driveFolderId,
  }));
}

export async function getSection(id: string): Promise<SectionListItem | null> {
  const s = await prisma.section.findUnique({ where: { id }, include: { _count: { select: { skus: true } } } });
  if (!s) return null;
  return {
    id: s.id,
    name: s.name,
    code: s.code,
    isActive: s.isActive,
    skuCount: s._count.skus,
    nextSkuCode: formatSkuCode(s.code, s.nextSkuNumber),
    nextSkuNumber: s.nextSkuNumber,
    etsySectionId: s.etsySectionId,
    driveFolderId: s.driveFolderId,
  };
}

export async function listSectionCodes(): Promise<string[]> {
  return (await prisma.section.findMany({ select: { code: true } })).map((s) => s.code);
}

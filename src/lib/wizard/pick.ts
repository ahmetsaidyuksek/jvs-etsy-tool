// "Liste uret" 1. adimi: Drive'a yuklenmis tasarimlarin bolumleri (hazir SKU sayisi, ilani olmayanlar, son tasarimlar).
import "server-only";
import { prisma } from "@/lib/db";
import { MAX_WIZARD_SKUS } from "./state";

export type PickSection = {
  id: string;
  name: string;
  code: string;
  /** Tasarimi Drive'a yuklenmis (hazir) SKU sayisi */
  ready: number;
  /** Hazir ama hic uygulama ilani olmayan SKU'lar (en yeni once, en fazla MAX_WIZARD_SKUS) */
  unlistedIds: string[];
  unlisted: number;
  /** Onizleme icin en yeni 4 hazir SKU */
  previewSkuIds: string[];
  lastAt: string | null;
};

export async function loadPickSections(): Promise<PickSection[]> {
  const [sections, skus] = await Promise.all([
    prisma.section.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, code: true } }),
    prisma.sku.findMany({
      where: { status: "ready", section: { isActive: true } },
      orderBy: { updatedAt: "desc" },
      select: { id: true, sectionId: true, updatedAt: true, _count: { select: { listings: { where: { origin: "app" } } } } },
    }),
  ]);
  const by = new Map<string, typeof skus>();
  for (const s of skus) by.set(s.sectionId, [...(by.get(s.sectionId) ?? []), s]);
  return sections.map((sec) => {
    const list = by.get(sec.id) ?? [];
    const unlisted = list.filter((s) => s._count.listings === 0);
    return {
      id: sec.id,
      name: sec.name,
      code: sec.code,
      ready: list.length,
      unlisted: unlisted.length,
      unlistedIds: unlisted.slice(0, MAX_WIZARD_SKUS).map((s) => s.id),
      previewSkuIds: list.slice(0, 4).map((s) => s.id),
      lastAt: list[0]?.updatedAt.toISOString() ?? null,
    };
  });
}

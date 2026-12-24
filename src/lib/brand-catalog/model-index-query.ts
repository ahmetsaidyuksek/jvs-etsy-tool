import "server-only";
import { prisma } from "@/lib/db";
import { toAgeGroup } from "./types";
import type { ModelIndexRow } from "./model-index";

/** Read only catalog metadata; no Etsy or Drive request and no profile/model changes. */
export async function listModelIndex(): Promise<ModelIndexRow[]> {
  const rows = await prisma.catalogModel.findMany({
    select: {
      id: true, name: true, code: true, kind: true, ageGroup: true,
      subcategory: { select: { id: true, name: true, taxonomyId: true } },
      taxonomyId: true, createdAt: true, updatedAt: true,
      brand: { select: { id: true, name: true, category: { select: { id: true, name: true, taxonomyId: true } } } },
      _count: { select: { colors: true } },
    },
    orderBy: { id: "asc" },
  });
  return rows.map((m) => ({
    id: m.id, name: m.name, code: m.code, kind: m.kind, ageGroup: toAgeGroup(m.ageGroup),
    categoryId: m.brand.category.id, category: m.brand.category.name,
    subcategoryId: m.subcategory?.id ?? null, subcategory: m.subcategory?.name ?? null,
    brandId: m.brand.id, brand: m.brand.name,
    taxonomyId: m.taxonomyId ?? m.subcategory?.taxonomyId ?? m.brand.category.taxonomyId,
    colorCount: m._count.colors, createdAt: m.createdAt.toISOString(), updatedAt: m.updatedAt.toISOString(),
  }));
}

/** Include empty categories/subcategories so filtered navigation remains correct. */
export async function listModelIndexCategories() {
  return prisma.catalogCategory.findMany({ select: { id: true, name: true, subcategories: { select: { id: true, name: true } } }, orderBy: { name: "asc" } });
}
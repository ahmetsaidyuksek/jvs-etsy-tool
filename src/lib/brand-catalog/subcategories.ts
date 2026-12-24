import "server-only";
import { prisma } from "@/lib/db";
import { CatalogError } from "./errors";
import { ensureBrandIdentity, brandKey } from "./brand-directory";
import { createModel, type ModelInput } from "./tree";

export type SubcategoryCard = { id: string; name: string; taxonomyId: number | null; models: number };

function cleanName(raw: string) {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name || [...name].length > 80) throw new CatalogError("ctlg.err.name", { max: 80 });
  return name;
}

export async function listSubcategories(categoryId: string): Promise<SubcategoryCard[]> {
  const rows = await prisma.catalogSubcategory.findMany({
    where: { categoryId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, taxonomyId: true, _count: { select: { models: true } } },
  });
  return rows.map(({ id, name, taxonomyId, _count }) => ({ id, name, taxonomyId, models: _count.models }));
}

export async function createSubcategory(categoryId: string, raw: string): Promise<string> {
  const name = cleanName(raw);
  if (!await prisma.catalogCategory.findUnique({ where: { id: categoryId }, select: { id: true } })) throw new CatalogError("ctlg.err.notFound");
  if (await prisma.catalogSubcategory.findUnique({ where: { categoryId_name: { categoryId, name } } })) throw new CatalogError("ctlg.err.exists", { name });
  const agg = await prisma.catalogSubcategory.aggregate({ where: { categoryId }, _max: { sortOrder: true } });
  return (await prisma.catalogSubcategory.create({ data: { categoryId, name, sortOrder: (agg._max.sortOrder ?? 0) + 1 } })).id;
}

export async function renameSubcategory(id: string, raw: string) {
  const name = cleanName(raw);
  const sub = await prisma.catalogSubcategory.findUnique({ where: { id }, select: { categoryId: true } });
  if (!sub) throw new CatalogError("ctlg.err.notFound");
  const duplicate = await prisma.catalogSubcategory.findFirst({ where: { categoryId: sub.categoryId, name, id: { not: id } } });
  if (duplicate) throw new CatalogError("ctlg.err.exists", { name });
  await prisma.catalogSubcategory.update({ where: { id }, data: { name } });
}

export async function setSubcategoryTaxonomy(id: string, taxonomyId: number | null) {
  if (!await prisma.catalogSubcategory.findUnique({ where: { id }, select: { id: true } })) throw new CatalogError("ctlg.err.notFound");
  await prisma.catalogSubcategory.update({ where: { id }, data: { taxonomyId } });
}

/** Deleting a folder detaches its models, never deletes them or their profiles. */
export async function deleteSubcategory(id: string) {
  await prisma.catalogSubcategory.delete({ where: { id } });
}

/** Validate every selected model belongs to the same root category before updating any. */
export async function assignModelsToSubcategory(categoryId: string, subcategoryId: string | null, ids: readonly string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return;
  if (subcategoryId && !await prisma.catalogSubcategory.findFirst({ where: { id: subcategoryId, categoryId }, select: { id: true } })) throw new CatalogError("ctlg.err.notFound");
  const count = await prisma.catalogModel.count({ where: { id: { in: unique }, brand: { categoryId } } });
  if (count !== unique.length) throw new CatalogError("ctlg.err.notFound");
  await prisma.catalogModel.updateMany({ where: { id: { in: unique }, brand: { categoryId } }, data: { subcategoryId } });
}

/** Keep the existing required brand relation internally, even for non-branded products. */
export async function createSubcategoryModel(categoryId: string, subcategoryId: string | null, brandId: string | null, input: ModelInput) {
  if (!await prisma.catalogCategory.findUnique({ where: { id: categoryId }, select: { id: true } })) throw new CatalogError("ctlg.err.notFound");
  if (subcategoryId && !await prisma.catalogSubcategory.findFirst({ where: { id: subcategoryId, categoryId }, select: { id: true } })) throw new CatalogError("ctlg.err.notFound");
  let selected = brandId;
  if (selected) {
    if (!await prisma.catalogBrand.findFirst({ where: { id: selected, categoryId }, select: { id: true } })) throw new CatalogError("ctlg.err.notFound");
  } else {
    const brand = await prisma.catalogBrand.upsert({
      where: { categoryId_name: { categoryId, name: "Unbranded" } },
      create: { categoryId, name: "Unbranded" },
      update: {},
      select: { id: true },
    });
    selected = brand.id;
  }
  return createModel(selected, input, subcategoryId);
}

/** Import one exact Etsy seller node into a user-chosen main category. */
export async function importTaxonomySubcategory(categoryId: string, node: { id: number; name: string }) {
  if (!await prisma.catalogCategory.findUnique({ where: { id: categoryId }, select: { id: true } })) throw new CatalogError("ctlg.err.notFound");
  const select = { id: true, name: true, taxonomyId: true } as const;
  const base = cleanName([...node.name.trim().replace(/\s+/g, " ")].slice(0, 80).join(""));
  for (let i = 0; i < 10; i++) {
    const existing = await prisma.catalogSubcategory.findFirst({ where: { categoryId, taxonomyId: node.id }, select });
    if (existing) return existing;
    const suffix = i === 0 ? "" : i === 1 ? ` (#${node.id})` : ` (#${node.id}-${i})`;
    const name = [...base].slice(0, 80 - suffix.length).join("") + suffix;
    try {
      return await prisma.catalogSubcategory.create({ data: { categoryId, name, taxonomyId: node.id }, select });
    } catch (err) {
      if (!(err && typeof err === "object" && "code" in err && err.code === "P2002")) throw err;
    }
  }
  throw new CatalogError("ctlg.err.exists", { name: base });
}

/** Persist individual brand membership; the same brand can exist in several subcategories. */
export async function listSubcategoryBrands(categoryId: string, subcategoryId: string) {
  const sub = await prisma.catalogSubcategory.findFirst({
    where: { id: subcategoryId, categoryId },
    select: { brands: { select: { brand: { select: { id: true, name: true } } } } },
  });
  if (!sub) throw new CatalogError("ctlg.err.notFound");
  return sub.brands.map((b) => b.brand).sort((a, b) => a.name.localeCompare(b.name));
}

export async function addSubcategoryBrand(categoryId: string, subcategoryId: string, raw: string): Promise<{ id: string; name: string }> {
  const name = cleanName(raw);
  const sub = await prisma.catalogSubcategory.findFirst({ where: { id: subcategoryId, categoryId, taxonomyId: { not: null } }, select: { id: true } });
  if (!sub) throw new CatalogError("ctlg.err.notFound");
  const identity = await ensureBrandIdentity(name);
  const canonical = identity?.name ?? "Unbranded";
  const existing = await prisma.catalogBrand.findMany({where:{categoryId},select:{id:true,name:true,identityId:true}});
  const same = existing.find(b=>identity && b.identityId===identity.id) ?? existing.find(b=>brandKey(b.name)===brandKey(canonical));
  const brand = same ? await prisma.catalogBrand.update({where:{id:same.id},data:{identityId:identity?.id??null},select:{id:true,name:true}}) : await prisma.catalogBrand.upsert({
    where:{categoryId_name:{categoryId,name:canonical}},create:{categoryId,name:canonical,identityId:identity?.id??null},update:{identityId:identity?.id??null},select:{id:true,name:true},
  });
  await prisma.catalogSubcategoryBrand.upsert({ where: { subcategoryId_brandId: { subcategoryId, brandId: brand.id } }, create: { subcategoryId, brandId: brand.id }, update: {} });
  return brand;
}

export async function createPlacedModel(categoryId: string, subcategoryId: string, brandId: string, input: ModelInput) {
  const link = await prisma.catalogSubcategoryBrand.findFirst({
    where: { subcategoryId, brandId, subcategory: { categoryId, taxonomyId: { not: null } }, brand: { categoryId } },
    select: { subcategoryId: true },
  });
  if (!link) throw new CatalogError("ctlg.err.notFound");
  return createModel(brandId, input, subcategoryId);
}

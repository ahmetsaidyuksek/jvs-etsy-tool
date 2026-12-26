import "server-only";
import { prisma } from "@/lib/db";
import { toAgeGroup } from "./types";
import type { ModelIndexRow } from "./model-index";
import { buildCatalogHierarchy, catalogDescendantIds, type CatalogBranch } from "./hierarchy";
import { loadTaxonomyTree } from "@/lib/etsy/load-options";

/** Read only catalog metadata; no Etsy or Drive request and no profile/model changes. */
export async function listModelIndex(categoryId?: string): Promise<ModelIndexRow[]> {
  const rows = await prisma.catalogModel.findMany({
    where: categoryId ? {brand:{categoryId}} : undefined,
    select: {
      media: categoryId ? {
        where:{status:"uploaded",source:"upload",driveFileId:{not:null},mimeType:{startsWith:"image/"}},
        select:{id:true},orderBy:[{rank:"asc"},{createdAt:"asc"}],take:1,
      } : false,
      id: true, name: true, code: true, kind: true, ageGroup: true,
      subcategory: { select: { id: true, name: true, taxonomyId: true } },
      taxonomyId: true, createdAt: true, updatedAt: true,
      brand: { select: { id: true, name: true, category: { select: { id: true, name: true, taxonomyId: true } } } },
      _count: { select: { colors: true } },
    },
    orderBy: { id: "asc" },
  });
  return rows.map((m) => ({
    ...(m.media?.length ? {imageId:m.media[0].id} : {}),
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
  const [categories,taxonomy] = await Promise.all([
    prisma.catalogCategory.findMany({ select: { id: true, name: true, taxonomyId: true, subcategories: { select: { id: true, name: true, taxonomyId:true, _count:{select:{models:true}} } } }, orderBy: { name: "asc" } }),
    loadTaxonomyTree().catch(()=>[]),
  ]);
  return categories.map(c=>{
    const tree = buildCatalogHierarchy(c,c.subcategories.map(s=>({...s,models:s._count.models})),taxonomy);
    const facets: {id:string;name:string;taxonomyId:number|null;descendantIds:string[]}[] = [];
    function visit(branch: CatalogBranch, prefix: string[]) {
      const path = [...prefix,branch.name];
      facets.push({id:branch.localId??branch.key,name:path.join(" / "),taxonomyId:branch.taxonomyId,descendantIds:catalogDescendantIds(branch)});
      branch.children.forEach(child=>visit(child,path));
    }
    tree.children.forEach(child=>visit(child,[]));
    return {id:c.id,name:c.name,subcategories:facets};
  });
}
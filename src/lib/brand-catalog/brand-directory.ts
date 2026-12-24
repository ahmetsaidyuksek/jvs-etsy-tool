import { getBusinessScope } from "@/lib/business-scope";
import "server-only";
import { prisma } from "@/lib/db";
import { CatalogError } from "./errors";

export const UNBRANDED = "Unbranded";
export function brandKey(raw: string) {
  // Keep the same ASCII case-folding as SQLite lower() used in the additive migration.
  return raw.trim().replace(/\s+/g," ").replace(/[A-Z]/g,c=>c.toLowerCase());
}
const cleaned = (raw: string) => raw.trim().replace(/\s+/g," ");

/** A master brand can exist with no categories and no models. */
export async function ensureBrandIdentity(raw: string) {
  const name = cleaned(raw);
  if (!name || [...name].length>80) throw new CatalogError("ctlg.err.name",{max:80});
  if (brandKey(name) === brandKey(UNBRANDED)) return null;
  const normalizedName = brandKey(name);
  return prisma.catalogBrandIdentity.upsert({where:{workspaceId_normalizedName:{workspaceId:(await getBusinessScope()).workspaceId,normalizedName}},create:{name,normalizedName},update:{},select:{id:true,name:true}});
}

export async function createDirectoryBrand(raw: string) {
  const identity = await ensureBrandIdentity(raw);
  if (!identity) throw new CatalogError("ctlg.directory.reserved");
  return identity;
}

/** Backwards-safe brand choices include existing records from an older deploy. */
export async function listDirectoryBrandNames() {
  const [all,legacy] = await Promise.all([
    prisma.catalogBrandIdentity.findMany({select:{name:true}}),
    prisma.catalogBrand.findMany({where:{identityId:null},select:{name:true}}),
  ]);
  return [...new Map([...legacy,...all].filter(b=>brandKey(b.name)!==brandKey(UNBRANDED)).map(b=>[brandKey(b.name),b.name])).values()].sort((a,b)=>a.localeCompare(b));
}

export type DirectoryBrandCard = { id:string; name:string; categories:number; models:number };
export async function listDirectoryBrands(): Promise<DirectoryBrandCard[]> {
  const rows = await prisma.catalogBrandIdentity.findMany({select:{id:true,name:true,brands:{select:{categoryId:true,models:{select:{subcategoryId:true}}}}},orderBy:{name:"asc"}});
  return rows.map(b=>({id:b.id,name:b.name,categories:new Set(b.brands.flatMap(s=>s.models.map(m=>s.categoryId+":"+ (m.subcategoryId??"")))).size,models:b.brands.reduce((sum,s)=>sum+s.models.length,0)}));
}

export type DirectoryModel = { id:string; name:string; code:string; categoryId:string; category:string; categoryTaxonomyId:number|null; brandId:string; subcategoryId:string|null; subcategory:string|null; taxonomyId:number|null; colorCount:number };
export async function getDirectoryBrand(id: string): Promise<{id:string;name:string;models:DirectoryModel[]}|null> {
  const row = await prisma.catalogBrandIdentity.findUnique({where:{id},select:{id:true,name:true,brands:{select:{id:true,category:{select:{id:true,name:true,taxonomyId:true}},models:{select:{id:true,name:true,code:true,subcategory:{select:{id:true,name:true,taxonomyId:true}},_count:{select:{colors:true}}},orderBy:{name:"asc"}}}}}});
  if(!row) return null;
  return {id:row.id,name:row.name,models:row.brands.flatMap(b=>b.models.map(m=>({id:m.id,name:m.name,code:m.code,categoryId:b.category.id,category:b.category.name,categoryTaxonomyId:b.category.taxonomyId,brandId:b.id,subcategoryId:m.subcategory?.id??null,subcategory:m.subcategory?.name??null,taxonomyId:m.subcategory?.taxonomyId??null,colorCount:m._count.colors})))};
}

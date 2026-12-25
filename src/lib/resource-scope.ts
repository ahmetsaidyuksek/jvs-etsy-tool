import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { fileKinds, catalogKinds, matches, parseRule, policyPrefix } from "./tag-rules";
import { idsOf } from "./shop-groups";

export const resourceKinds = ["Section","ListingProfile","LibraryMockup","CatalogModel","CatalogSupplier","MockupColor"] as const;
export type ResourceKind = typeof resourceKinds[number];
export type Grants = Partial<Record<ResourceKind|typeof fileKinds[number],string[]>>;

export async function shopGrants(tx: Prisma.TransactionClient, workspaceId:string, shopRecordId:string, allowTags=true,explicitModelsOnly=false):Promise<Grants> {
  const grants=await tx.resourceGrant.findMany({where:{workspaceId,OR:[
    {target:"shop:"+shopRecordId},{target:{startsWith:"group:"}},{target:{startsWith:policyPrefix}},
  ]},select:{kind:true,resourceId:true,target:true}});
  const groups=grants.some(row=>!row.target.startsWith("shop:"))?
    await tx.shopGroup.findMany({where:{workspaceId},select:{id:true,shopIds:true}}):[];
  const tags=new Set(groups.filter(g=>idsOf(g.shopIds).includes(shopRecordId)).map(g=>g.id));
  const result:Grants={};
  for(const kind of [...resourceKinds,...fileKinds]){
    const ids=new Set<string>(),controlled=new Set<string>(),matched=new Set<string>();
    for(const row of grants){
      if(row.kind!==kind)continue;
      if(row.target.startsWith(policyPrefix)){
        const rule=parseRule(row.target);
        if(rule?.mode==="keep")continue;
        controlled.add(row.resourceId);
        if(allowTags && rule && matches(rule,tags))matched.add(row.resourceId);
      }else if(row.target==="shop:"+shopRecordId || (row.target.startsWith("group:") && tags.has(row.target.slice(6)))){
        ids.add(row.resourceId);
      }
    }
    // Catalog items historically have an unrestricted default. Do not switch
    // unrelated items to an allowlist just because another item gained a rule.
    const catalog=catalogKinds.some(k=>k===kind);
    if(catalog && controlled.size && !ids.size && !(explicitModelsOnly && kind==="CatalogModel")){
      const args={where:{workspaceId},select:{id:true}};
      const rows=kind==="CatalogModel"?await tx.catalogModel.findMany(args):
        kind==="MockupColor"?await tx.mockupColor.findMany(args):await tx.catalogSupplier.findMany(args);
      for(const row of rows)ids.add(row.id);
    }
    for(const id of controlled)ids.delete(id);
    for(const id of matched)ids.add(id);
    if(ids.size || (catalog && controlled.size))result[kind]=Array.from(ids);
  }
  return result;
}
export function visibleResources(kind:ResourceKind, shop:string, grants:Grants={}){
  const ids=grants[kind];
  return ids?.length ? {OR:[{homeShopId:shop},{id:{in:ids}}]} : {homeShopId:shop};
}

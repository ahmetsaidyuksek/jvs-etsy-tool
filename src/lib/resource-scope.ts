import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { idsOf } from "./shop-groups";

export const resourceKinds = ["Section","ListingProfile","LibraryMockup","CatalogModel","CatalogSupplier","MockupColor"] as const;
export type ResourceKind = typeof resourceKinds[number];
export type Grants = Partial<Record<ResourceKind,string[]>>;

export async function shopGrants(tx: Prisma.TransactionClient, workspaceId:string, shopRecordId:string):Promise<Grants> {
  const grants = await tx.resourceGrant.findMany({where:{workspaceId,OR:[{target:"shop:"+shopRecordId},{target:{startsWith:"group:"}}]},
    select:{kind:true,resourceId:true,target:true}});
  const groups = grants.some(g=>g.target.startsWith("group:")) ? await tx.shopGroup.findMany({where:{workspaceId},select:{id:true,shopIds:true}}) : [];
  const targets = new Set(["shop:"+shopRecordId,...groups.filter(g=>idsOf(g.shopIds).includes(shopRecordId)).map(g=>"group:"+g.id)]);
  const result:Grants={};
  for(const kind of resourceKinds){
    const ids = new Set(grants.filter(g=>g.kind===kind && targets.has(g.target)).map(g=>g.resourceId));
    if(ids.size) result[kind]=Array.from(ids);
  }
  return result;
}
export function visibleResources(kind:ResourceKind, shop:string, grants:Grants={}){
  const ids=grants[kind];
  return ids?.length ? {OR:[{homeShopId:shop},{id:{in:ids}}]} : {homeShopId:shop};
}

import "server-only";
import { cache } from "react";
import { platformPrisma } from "@/lib/db";
export type ShopGroupView = {id:string; name:string; shopIds:string[]};
export function idsOf(text: string):string[] {
  try {
    const raw: unknown = JSON.parse(text);
    return Array.isArray(raw) ? [...new Set(raw.filter((v):v is string => typeof v === "string" && !!v))] : [];
  } catch { return []; }
}
export const listShopGroups = cache(async (workspaceId:string): Promise<ShopGroupView[]> => {
  const groups = await platformPrisma.shopGroup.findMany({where:{workspaceId},orderBy:{name:"asc"}});
  return groups.map(g=>({id:g.id,name:g.name,shopIds:idsOf(g.shopIds)}));
});

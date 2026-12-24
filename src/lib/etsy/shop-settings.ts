import "server-only";
import { prisma } from "@/lib/db";
import type { AuthSession } from "@/lib/auth/store";
import { authorizeShopSession, ShopAccessError } from "./shop-registry";
import type { Prisma } from "@/generated/prisma/client";
import { getLegacyConnectionStatus, type ConnectionStatus } from "./index";
import { currentShopState } from "./shop-view";
import { needsEmailVerification } from "@/lib/auth/email-policy";

type Principal=Pick<AuthSession,"accountId"|"workspaceId"|"tokenHash"|"version">;
export async function selectedSettingsShop(session:AuthSession,expectedId?:string|null) {
  const state=await currentShopState(session);
  const selected=state.shops.find(s=>s.id===state.view.selectedId&&!s.archivedAt);
  if(expectedId!==undefined && expectedId!==state.view.selectedId)throw new ShopAccessError("connectionChanged");
  if(!selected && !state.view.legacyBusiness)throw new ShopAccessError("unavailable");
  return {selected,legacy:state.view.legacyBusiness};
}
async function check(tx:Prisma.TransactionClient,session:Principal,id:string){
  await authorizeShopSession(tx,session);
  const shop=await tx.authWorkspaceShop.findUnique({where:{workspaceId_id:{workspaceId:session.workspaceId,id}}});
  if(!shop||shop.source!=="managed"||shop.archivedAt)throw new ShopAccessError("unavailable");
  return shop;
}
export type SettingRows={key:string;value:string}[];
export async function readManagedSettings(session:Principal,id:string):Promise<SettingRows>{
  return prisma.$transaction(async tx=>{
    await check(tx,session,id);
    return tx.authWorkspaceShopSetting.findMany({where:{workspaceId:session.workspaceId,shopRecordId:id},select:{key:true,value:true}});
  });
}
export async function writeManagedSettings(session:Principal,id:string,entries:readonly (readonly [string,string|null])[]){
  return prisma.$transaction(async tx=>{
    await check(tx,session,id);
    for(const [key,value] of entries) {
      const scope={workspaceId:session.workspaceId,shopRecordId:id,key};
      if(value===null)await tx.authWorkspaceShopSetting.deleteMany({where:scope});
      else await tx.authWorkspaceShopSetting.upsert({where:{workspaceId_shopRecordId_key:scope},create:{...scope,value},update:{value}});
    }
  });
}
export async function selectedConnectionStatus(session:AuthSession,id:string|null):Promise<ConnectionStatus>{
  if(needsEmailVerification(session))throw new ShopAccessError("forbidden");
  if(id===null){if(!session.legacyAccess)throw new ShopAccessError("forbidden");return getLegacyConnectionStatus();}
  const shop=await prisma.$transaction(async tx=>{
    await authorizeShopSession(tx,session);
    return tx.authWorkspaceShop.findUnique({where:{workspaceId_id:{workspaceId:session.workspaceId,id}},select:{etsyShopId:true,name:true,source:true,archivedAt:true,credential:{select:{expiresAt:true}}}});
  });
  if(!shop||shop.archivedAt)throw new ShopAccessError("unavailable");
  if(shop.source==="legacy"){
    if(!session.legacyAccess)throw new ShopAccessError("forbidden");
    const status=await getLegacyConnectionStatus();
    if(status.boundShopId!==shop.etsyShopId)throw new ShopAccessError("connectionChanged");
    return status;
  }
  return {connected:!!shop.credential,shopName:shop.name,shopId:shop.etsyShopId,boundShopId:shop.etsyShopId,expiresAt:shop.credential?.expiresAt??null};
}

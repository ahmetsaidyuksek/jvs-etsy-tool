import "server-only";
import {cache} from "react";
import type { AuthSession } from "@/lib/auth/store";
import type { BusinessScope } from "@/lib/business-scope";
import { platformPrisma as db } from "@/lib/db";
import { shopGrants, type Grants } from "@/lib/resource-scope";
import { assignments, type Access } from "./access";
import { permissions, type Permission } from "./permissions";
export { withAssigned,readAssigned } from "@/lib/business-scope";
export type { Access } from "./access";

export async function recordDelegation(session: AuthSession, access: Access, permission: Permission, result: "ok" | "denied" | "failed") {
  await db.teamEvent.create({data:{
    workspaceId:access.workspaceId, actorId:session.accountId, target:"assigned",
    shopRecordId:access.shopRecordId, action:permission, result,
  }});
}

function grantSignature(grants: Grants) {
  return JSON.stringify(Object.entries(grants).map(([name,ids])=>[name,[...ids].sort()]).sort());
}

async function read(session:AuthSession,id:string){
    return db.$transaction(async tx=>{
      const [access]=await assignments(tx,session,id);
      if(!access)return null;
      const {workspaceId}=access;
      const shop=await tx.authWorkspaceShop.findFirst({
        where:{workspaceId,id,archivedAt:null},select:{id:true,source:true,etsyShopId:true,name:true},
      });
      if(!shop)return null;
      const grants=await shopGrants(tx,workspaceId,id,access.keys.includes("resources.use"));
      // Shop catalog restrictions still apply without access to shared files.
      if(!access.keys.includes("resources.use")){
        delete grants.Section;
        delete grants.LibraryMockup;
        delete grants.ListingProfile;
      }
      return {access,shop,grants};
    },{timeout:15000});
  }
// Deduplicate reads within a single server render. Actions, downloads and
// pre-write rechecks always query the current assignment independently.
const panelAccess=cache(read);
export async function authorizeDelegation(session: AuthSession,id:string,permission:Permission,panel=false):Promise<{scope:BusinessScope;access:Access}> {
  if(typeof id!=="string" || !id || id.length>160 || !permissions.includes(permission))throw Error("Invalid assignment");
  const current=await (panel?panelAccess:read)(session,id);
  if(!current||!current.access.keys.includes(permission)){
    const known=await db.teamAssignment.findFirst({where:{accountId:session.accountId,shopRecordId:id},select:{workspaceId:true}});
    await db.teamEvent.create({data:{workspaceId:known?.workspaceId??session.workspaceId,actorId:session.accountId,
      target:"assigned",shopRecordId:known?id:null,action:permission,result:"denied"}});
    throw Error("Shop access denied");
  }
  const {access,shop,grants}=current;
  const signature=grantSignature(grants);
  async function recheck(){
    const latest=await read(session,id);
    if(!latest || latest.access.workspaceId!==access.workspaceId || latest.shop.etsyShopId!==shop.etsyShopId ||
       latest.shop.source!==shop.source || latest.access.keys.join()!==access.keys.join() ||
       grantSignature(latest.grants)!==signature)throw Error("Shop access changed");
  }
  return {access,scope:{
    workspaceId:access.workspaceId,shopRecordId:id,accountId:session.accountId,activeIds:[id],
    session:null,system:false,shop,allShops:false,grants,delegated:{permission,keys:access.keys,recheck}
  }};
}

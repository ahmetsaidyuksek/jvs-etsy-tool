import "server-only";
import {platformPrisma as db} from "@/lib/db";
import type {AuthSession} from "@/lib/auth/store";
import {assignments,grantDetails} from "./access";
import {resolveTeam} from "./authority";


export async function recordPresence(session:AuthSession,shop:string|null){
  return db.$transaction(async tx=>{
    if(shop && !(await assignments(tx,session,shop)).length)return false;
    const now=new Date();
    const updated=await tx.authSession.updateMany({where:{
      tokenHash:session.tokenHash,accountId:session.accountId,accountVersion:session.version,
      account:{sessionVersion:session.version},workspaceId:session.workspaceId,expiresAt:{gt:now},
    },data:{lastActiveAt:now,activeShopId:shop}});
    return updated.count===1;
  });
}

export async function onlineStaff(session:AuthSession,manage:string|null){
  if(!session.emailVerified || !session.mfaVerifiedAt)throw Error("Verification required");
  return db.$transaction(async tx=>{
    const {workspaceId}=await resolveTeam(tx,session,manage);
    const now=new Date();
    const shops=await tx.authWorkspaceShop.findMany({where:{workspaceId,archivedAt:null,id:manage??undefined},
      select:{id:true,name:true,etsyShopId:true}});
    const names=new Map(shops.map(s=>[s.id,s.name||"#"+s.etsyShopId]));
    const active=await tx.authSession.findMany({where:{
      lastActiveAt:{gt:new Date(+now-180000),lte:now},expiresAt:{gt:now},activeShopId:manage??{not:null},
      mfaVerifiedAt:{not:null},accountId:{not:session.accountId},
      account:{emailVerifiedAt:{not:null},memberships:{some:{workspaceId,role:"member",suspendedAt:null}}},
    },orderBy:{lastActiveAt:"desc"},select:{activeShopId:true,accountId:true,accountVersion:true,lastActiveAt:true,
      account:{select:{sessionVersion:true,email:true,displayName:true}}}});
    const grants=new Map<string,ReturnType<typeof grantDetails>>();
    const key=(id:string,shop:string)=>JSON.stringify([id,shop]);
    for(let i=0;i<active.length;i+=100){
      const pairs=active.slice(i,i+100).flatMap(r=>r.activeShopId && names.has(r.activeShopId)
        ? [{accountId:r.accountId,shopRecordId:r.activeShopId}] : []);
      if(!pairs.length)continue;
      const matching=await tx.teamAssignment.findMany({where:{workspaceId,OR:pairs,
        AND:{OR:[{expiresAt:null},{expiresAt:{gt:now}}]}},include:{role:true}});
      for(const r of matching)grants.set(key(r.accountId,r.shopRecordId),grantDetails(r));
    }
    const seen=new Set<string>();
    const people=[];
    for(const row of active){
      const {accountId,account,activeShopId:shopRecordId}=row;
      if(!shopRecordId || !names.has(shopRecordId) || row.accountVersion!==account.sessionVersion || seen.has(accountId))continue;
      const grant=grants.get(key(accountId,shopRecordId));
      if(!grant)continue;
      seen.add(accountId);
      people.push({email:account.email,name:account.displayName,role:grant.roleName,shop:names.get(shopRecordId),last:row.lastActiveAt!});
    }
    return {people,shop:manage?names.get(manage):null};
  });
}

import "server-only";
import {platformPrisma as db} from "@/lib/db";
import {listShopGroups} from "@/lib/shop-groups";
import type {AuthSession} from "@/lib/auth/store";
import {resolveTeam,revision} from "./authority";
import {fixedRoles} from "./roles";
import {overrideSchema,scopeSchema,type Template,type Scope} from "./scope";

export async function dashboard(session:AuthSession,manage:string|null=null) {
  return db.$transaction(async tx=>{
  const {workspaceId}=await resolveTeam(tx,session,manage);
  const shopRecordId=manage??undefined;
  const [shops,groups,roles,members,invites] = await Promise.all([
    tx.authWorkspaceShop.findMany({where:{workspaceId,id:shopRecordId},select:{id:true,name:true,etsyShopId:true,archivedAt:true},orderBy:{name:"asc"}}),
    manage ? [] : listShopGroups(workspaceId),
    tx.teamRole.findMany({where:{workspaceId,shopRecordId:manage??{not:""}},orderBy:{name:"asc"}}),
    tx.authMembership.findMany({where:{workspaceId,role:"member",assignments:manage?{some:{shopRecordId}}:undefined},include:{account:{select:{email:true}},assignments:{where:{workspaceId,shopRecordId}}}}),
    tx.teamInvitation.findMany({where:{workspaceId},orderBy:{createdAt:"desc"},select:{id:true,email:true,status:true,expiresAt:true,scope:true}}),
  ]);

  const templates:Template[] = [...fixedRoles,...roles.map(role=>({...role,updatedAt:role.updatedAt.toISOString()}))];
  return {
    manage,self:session.accountId,selfEmail:session.email,
    shops:shops.map(shop=>({id:shop.id,name:shop.name || "#"+shop.etsyShopId,archived:!!shop.archivedAt})),
    groups, templates,
    members:members.map(m=>({
      id:m.accountId,email:m.account.email,suspended:!!m.suspendedAt,
      revisions:Object.fromEntries(m.assignments.map(row=>[row.shopRecordId,revision(row,roles.find(r=>r.id===row.roleId)?.updatedAt)])),
      rows:m.assignments.map(row=>({
        shopRecordId:row.shopRecordId,roleId:row.fixedRole??row.roleId,
        roleVersion:templates.find(t=>t.id===(row.fixedRole??row.roleId))?.updatedAt ?? null,
        overrides:overrideSchema.parse(JSON.parse(row.overrides)),
        expiresAt:row.expiresAt?.toISOString() ?? null,
      })) satisfies Scope,
    })),
    invites:invites.map(invite=>({
      id:invite.id,email:invite.email,status:invite.status==="pending" && invite.expiresAt<=new Date() ? "expired" : invite.status,
      expiresAt:invite.expiresAt.toISOString(),rows:scopeSchema.parse(JSON.parse(invite.scope)),
    })).filter(i=>!manage || (i.rows.length===1 && i.rows[0].shopRecordId===manage)),
  };
  },{timeout:15000});
}
export type Dashboard = Awaited<ReturnType<typeof dashboard>>;

import "server-only";
import {platformPrisma as db} from "@/lib/db";
import {labels} from "./labels";
import {listShopGroups} from "@/lib/shop-groups";
import type {AuthSession} from "@/lib/auth/store";
import {ownerCheck} from "./invite";
import {overrideSchema,scopeSchema,type Scope} from "./scope";

export async function dashboard(session:AuthSession,locale:keyof typeof labels="en") {
  await ownerCheck(db,session);
  const workspaceId = session.workspaceId;
  const [shops,groups,roles,members,invites,events] = await Promise.all([
    db.authWorkspaceShop.findMany({where:{workspaceId},select:{id:true,name:true,etsyShopId:true,archivedAt:true},orderBy:{name:"asc"}}),
    listShopGroups(workspaceId),
    db.teamRole.findMany({where:{workspaceId},orderBy:{name:"asc"}}),
    db.authMembership.findMany({where:{workspaceId,role:"member"},include:{account:{select:{email:true}},assignments:{where:{workspaceId}}}}),
    db.teamInvitation.findMany({where:{workspaceId},orderBy:{createdAt:"desc"},omit:{tokenHash:true}}),
    db.teamEvent.findMany({where:{workspaceId},orderBy:{createdAt:"desc"},take:100}),
  ]);
  const actors = await db.authAccount.findMany({where:{id:{in:events.map(row=>row.actorId)},memberships:{some:{workspaceId}}},select:{id:true,email:true}});
  const templates = roles.map(role=>({...role,updatedAt:role.updatedAt.toISOString()}));
  return {
    shops:shops.map(shop=>({id:shop.id,name:shop.name || "#"+shop.etsyShopId,archived:!!shop.archivedAt})),
    groups, templates,
    members:members.map(m=>({
      id:m.accountId,email:m.account.email,suspended:!!m.suspendedAt,
      rows:m.assignments.map(row=>({
        shopRecordId:row.shopRecordId,roleId:row.roleId,
        roleVersion:templates.find(t=>t.id===row.roleId)?.updatedAt ?? null,
        overrides:overrideSchema.parse(JSON.parse(row.overrides)),
        expiresAt:row.expiresAt?.toISOString() ?? null,
      })) satisfies Scope,
    })),
    invites:invites.map(invite=>({
      id:invite.id,email:invite.email,status:invite.status==="pending" && invite.expiresAt<=new Date() ? "expired" : invite.status,
      expiresAt:invite.expiresAt.toISOString(),rows:scopeSchema.parse(JSON.parse(invite.scope)),
    })),
    events:events.map(({id,action,result,target,shopRecordId,createdAt,actorId})=>({id,action,result,target,shopRecordId,createdAt:createdAt.toISOString(),actor:actors.find(a=>a.id===actorId)?.email ?? labels[locale].agent})),
  };
}
export type Dashboard = Awaited<ReturnType<typeof dashboard>>;

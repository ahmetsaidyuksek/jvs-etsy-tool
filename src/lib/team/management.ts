import "server-only";
import { z } from "zod";
import { platformPrisma as db } from "@/lib/db";
import type { AuthSession } from "@/lib/auth/store";
import { effectivePermissions, availablePermissions, missingPermissions } from "./permissions";
import { checkedScope, logScope } from "./invite";
import {requireScope,resolveTeam,revision} from "./authority";
import {assignmentData,reservedName} from "./roles";
import { rowSchema,scopeSchema } from "./scope";

const key = z.string().min(1).max(160);
export const operation = z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("invite"),email:z.email(),scope:scopeSchema}),
  z.strictObject({action:z.literal("role"),shopRecordId:key,id:key.nullable(),version:z.iso.datetime().nullable(),
    name:z.string().trim().min(1).max(60),keys:z.array(z.enum(availablePermissions)).min(1).max(availablePermissions.length),impact:z.array(z.string()).max(5000)}),
  z.strictObject({action:z.literal("deleteRole"),shopRecordId:key,id:key,version:z.iso.datetime()}),
  z.strictObject({action:z.literal("assign"),accountId:key,row:rowSchema,revision:key}),
  z.strictObject({action:z.literal("revoke"),id:key}),
  z.strictObject({action:z.literal("remove"),accountId:key,shopRecordId:key}),
  z.strictObject({action:z.enum(["suspend","resume","disconnect"]),accountId:key}),
]);
export type Operation = z.infer<typeof operation>;
export const impactKey = (email:string,shopRecordId:string,overrides:string) => JSON.stringify([email,shopRecordId,overrides]);

export async function changeTeam(actor:AuthSession, proposal:Exclude<Operation,{action:"invite"}>,manage:string|null=null) {
  const actorId=actor.accountId;
  const input=operation.parse(proposal);
  if(input.action==="invite")throw Error("Use invitation delivery");
  const {action} = input;
  return db.$transaction(async tx => {
    const {workspaceId}=await resolveTeam(tx,actor,manage);
    if(action==="role" || action==="deleteRole"){
      const {shopRecordId}=input;
      requireScope([input],manage);
      await tx.authWorkspaceShop.findFirstOrThrow({where:{workspaceId,id:shopRecordId,archivedAt:null}});
      if(input.id?.startsWith("fixed:"))throw Error("Fixed role");
      if(action==="deleteRole"){
        const role=await tx.teamRole.delete({where:{workspaceId,id:input.id,shopRecordId,updatedAt:new Date(input.version),assignments:{none:{}}}});
        await revokeOffers(input.id);
        await tx.teamEvent.create({data:{workspaceId,actorId,shopRecordId,target:role.name,action}});
        return;
      }
      if(reservedName(input.name))throw Error("Reserved name");
      const {id,name,keys,version,impact} = input;
      if (missingPermissions(keys).length) throw Error("Missing permissions");
      const data = {name, permissions:JSON.stringify([...new Set(keys)])};
      if (id) {
        const assignments = await tx.teamAssignment.findMany({where:{workspaceId,shopRecordId,roleId:id},include:{membership:{select:{account:{select:{email:true}}}}}});
        const current = assignments.map(row => impactKey(row.membership.account.email,row.shopRecordId,row.overrides));
        if (!version || JSON.stringify(current.sort()) !== JSON.stringify(impact.sort())) throw Error("Review changed");
        for(const row of assignments) {
          const after = effectivePermissions(data.permissions,row.overrides);
          if(!after.length || missingPermissions(after).length) throw Error("Review member overrides");
        }
        await tx.teamRole.update({where:{workspaceId,shopRecordId,id,updatedAt:new Date(version)},data});
        await revokeOffers(id);
        if(assignments.length) await tx.teamEvent.createMany({data:assignments.map(row => ({
          workspaceId,actorId,shopRecordId:row.shopRecordId,target:row.membership.account.email,action,
        }))});
      } else {
        await tx.teamRole.create({data:{workspaceId,shopRecordId,...data}});
      }
      await tx.teamEvent.create({data:{workspaceId,actorId,shopRecordId,target:name,action}});
      return;
    }
    async function revokeOffers(roleId:string){
      const offers=await tx.teamInvitation.findMany({where:{workspaceId,status:"pending",expiresAt:{gt:new Date()}}});
      for(const invite of offers){
        const rows=scopeSchema.parse(JSON.parse(invite.scope));
        if(!rows.some(row=>row.roleId===roleId))continue;
        requireScope(rows,manage);
        await tx.teamInvitation.update({where:{id:invite.id},data:{status:"revoked"}});
        await logScope(tx,workspaceId,actorId,invite.email,rows,"revoke");
      }
    }
    if (action === "revoke") {
      const invite = await tx.teamInvitation.update({where:{id:input.id,workspaceId,status:"pending"},data:{status:"revoked"}});
      const rows=scopeSchema.parse(JSON.parse(invite.scope));
      requireScope(rows,manage);
      await logScope(tx,workspaceId,actorId,invite.email,rows,action);
      return;
    }
    const {accountId} = input;
    if(accountId===actorId || (manage && action!=="assign" && action!=="remove"))throw Error("Forbidden");
    const membership = await tx.authMembership.findFirstOrThrow({
      where:{workspaceId,accountId,role:"member"},include:{account:{select:{email:true}},assignments:{where:{shopRecordId:manage??undefined},include:{role:true}}},
    });
    const email = membership.account.email;
    const shopRecordId=action==="assign"?input.row.shopRecordId:action==="remove"?input.shopRecordId:null;
    if (shopRecordId && (action==="assign" || action==="remove")) {
      requireScope([{shopRecordId}],manage);
      const where={accountId_workspaceId_shopRecordId:{accountId,workspaceId,shopRecordId}};
      if(action==="assign"){
        const current=membership.assignments.find(r=>r.shopRecordId===shopRecordId);
        if(membership.suspendedAt || !current || revision(current,current.role?.updatedAt)!==input.revision)throw Error("Review changed");
        await checkedScope(tx,workspaceId,[input.row]);
        await tx.teamAssignment.update({where,data:assignmentData(input.row)});
      } else await tx.teamAssignment.delete({where});
      await tx.teamEvent.create({data:{workspaceId,actorId,target:email,shopRecordId,action}});
    } else {
      const where = {workspaceId,accountId,role:"member"};
      if (action === "disconnect") await tx.authMembership.deleteMany({where});
      else await tx.authMembership.updateMany({where,data:{suspendedAt:action === "suspend" ? new Date() : null}});
      const shopIds = membership.assignments.map(row => row.shopRecordId);
      await tx.teamEvent.createMany({data:(shopIds.length ? shopIds : [null]).map(shopRecordId => ({workspaceId,actorId,target:email,shopRecordId,action}))});
    }
    // A previously issued offer must not undo a removal.
    if(action !== "resume") {
      const pending = await tx.teamInvitation.findMany({where:{workspaceId,OR:[{email},{issuedByAdminId:accountId}],status:"pending",expiresAt:{gt:new Date()}}});
      for(const invite of pending) {
        const rows = scopeSchema.parse(JSON.parse(invite.scope));
        if(shopRecordId && !rows.some(row=>row.shopRecordId===shopRecordId))continue;
        requireScope(rows,manage);
        await tx.teamInvitation.update({where:{id:invite.id},data:{status:"revoked"}});
        await logScope(tx,workspaceId,actorId,invite.email,rows,"revoke");
      }
    }
  });
}

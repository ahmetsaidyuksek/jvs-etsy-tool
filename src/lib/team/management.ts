import "server-only";
import { z } from "zod";
import { platformPrisma as db } from "@/lib/db";
import type { AuthSession } from "@/lib/auth/store";
import { effectivePermissions, availablePermissions, missingPermissions } from "./permissions";
import { ownerCheck, logScope } from "./invite";
import { scopeSchema } from "./scope";

const key = z.string().min(1).max(160);
export const operation = z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("invite"),email:z.email(),scope:scopeSchema}),
  z.strictObject({action:z.literal("role"),id:key.nullable(),version:z.iso.datetime().nullable(),
    name:z.string().trim().min(1).max(60),keys:z.array(z.enum(availablePermissions)).min(1).max(availablePermissions.length),impact:z.array(z.string()).max(5000)}),
  z.strictObject({action:z.literal("revoke"),id:key}),
  z.strictObject({action:z.literal("remove"),accountId:key,shopRecordId:key}),
  z.strictObject({action:z.enum(["suspend","resume","disconnect"]),accountId:key}),
]);
export type Operation = z.infer<typeof operation>;
export const impactKey = (email:string,shopRecordId:string,overrides:string) => JSON.stringify([email,shopRecordId,overrides]);

export async function changeTeam(actor:AuthSession, input:Exclude<Operation,{action:"invite"}>) {
  const {workspaceId,accountId:actorId} = actor;
  const {action} = input;
  return db.$transaction(async tx => {
    await ownerCheck(tx,actor);
    if(action === "role") {
      const {id,name,keys,version,impact} = input;
      if (missingPermissions(keys).length) throw Error("Missing permissions");
      const data = {name, permissions:JSON.stringify([...new Set(keys)])};
      if (id) {
        const assignments = await tx.teamAssignment.findMany({where:{workspaceId,roleId:id},include:{membership:{select:{account:{select:{email:true}}}}}});
        const current = assignments.map(row => impactKey(row.membership.account.email,row.shopRecordId,row.overrides));
        if (!version || JSON.stringify(current.sort()) !== JSON.stringify(impact.sort())) throw Error("Review changed");
        for(const row of assignments) {
          const after = effectivePermissions(data.permissions,row.overrides);
          if(missingPermissions(after).length) throw Error("Review member overrides");
        }
        await tx.teamRole.update({where:{workspaceId,id,updatedAt:new Date(version)},data});
        const invites = await tx.teamInvitation.findMany({where:{workspaceId,status:"pending"}});
        for (const invite of invites) {
          const rows = scopeSchema.parse(JSON.parse(invite.scope));
          if (rows.some(row => row.roleId === id)) {
            await tx.teamInvitation.update({where:{id:invite.id},data:{status:"revoked"}});
            await logScope(tx,workspaceId,actorId,invite.email,rows,"revoke");
          }
        }
        if(assignments.length) await tx.teamEvent.createMany({data:assignments.map(row => ({
          workspaceId,actorId,shopRecordId:row.shopRecordId,target:row.membership.account.email,action,
        }))});
      } else {
        await tx.teamRole.create({data:{workspaceId,...data}});
      }
      await tx.teamEvent.create({data:{workspaceId,actorId,target:name,action}});
      return;
    }
    if (action === "revoke") {
      const invite = await tx.teamInvitation.update({where:{id:input.id,workspaceId,status:"pending"},data:{status:"revoked"}});
      await logScope(tx,workspaceId,actorId,invite.email,scopeSchema.parse(JSON.parse(invite.scope)),action);
      return;
    }
    const {accountId} = input;
    const membership = await tx.authMembership.findFirstOrThrow({
      where:{workspaceId,accountId,role:"member"},include:{account:{select:{email:true}},assignments:true},
    });
    const email = membership.account.email;
    if (action === "remove") {
      const {shopRecordId} = input;
      await tx.teamAssignment.delete({where:{accountId_workspaceId_shopRecordId:{accountId,workspaceId,shopRecordId}}});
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
      const pending = await tx.teamInvitation.findMany({where:{workspaceId,email,status:"pending"}});
      for(const invite of pending) {
        const rows = scopeSchema.parse(JSON.parse(invite.scope));
        if(action === "remove" && !rows.some(row => row.shopRecordId === input.shopRecordId)) continue;
        await tx.teamInvitation.update({where:{id:invite.id},data:{status:"revoked"}});
        await logScope(tx,workspaceId,actorId,email,rows,"revoke");
      }
    }
  });
}

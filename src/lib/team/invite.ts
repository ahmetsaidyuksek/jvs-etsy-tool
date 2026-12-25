import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { platformPrisma as db } from "@/lib/db";
import { normalizeEmail } from "@/lib/auth/password";
import {assignmentData,fixedRoles} from "./roles";
import {requireScope,resolveTeam,type Actor} from "./authority";
export {ownerCheck} from "./authority";
import type { AuthSession } from "@/lib/auth/store";
import type { Prisma, TeamInvitation } from "@/generated/prisma/client";
import { scopeSchema, summarize, type Scope } from "./scope";

type Tx = Prisma.TransactionClient;
export const inviteCookie = "team-invitation";
export const lifetime = 72 * 3600;
const digest = (token:string) => createHash("sha256")
  .update(JSON.stringify(["team-invite-v1",process.env.VERCEL_ENV ?? "local", process.env.VERCEL_PROJECT_ID, token]))
  .digest("hex");

export async function checkedScope(tx: Tx, workspaceId: string, input: unknown) {
  const rows = scopeSchema.parse(input);
  const shops = await tx.authWorkspaceShop.findMany({
    where:{workspaceId,id:{in:rows.map(row => row.shopRecordId)},archivedAt:null},
    select:{id:true,name:true,etsyShopId:true},
  });
  const roles = await tx.teamRole.findMany({where:{workspaceId,id:{in:rows.flatMap(row => row.roleId ? [row.roleId] : [])}}});
  const templates = [...fixedRoles,...roles.map(role => ({...role,updatedAt:role.updatedAt.toISOString()}))];
  if (shops.length !== rows.length || rows.some(row => !summarize(row,templates).valid)) throw Error("Invalid scope");
  return {rows, shops, templates};
}

export async function logScope(tx:Tx, workspaceId:string, actorId:string, target:string, rows:Scope, action:string, result="ok") {
  await tx.teamEvent.createMany({data:rows.map(({shopRecordId}) => ({workspaceId,actorId,target,shopRecordId,action,result}))});
}

export async function issueInvitation(actor:Actor, emailInput:unknown, input:unknown, send:(token:string, expiresAt:Date, name:string|null,workspace?:string)=>Promise<void>,manage:string|null=null) {
  const email = normalizeEmail(emailInput);
  if (!email || email === actor.email) throw Error("Invalid recipient");
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + lifetime * 1000);

  const invitation = await db.$transaction(async tx => {
    const {workspaceId,name:workspace}=await resolveTeam(tx,actor,manage);
    if(await tx.authMembership.findFirst({where:{workspaceId,role:"owner",account:{email}}}))throw Error("Owner cannot be invited");
    const {shops,rows} = await checkedScope(tx,workspaceId,input);
    requireScope(rows,manage);
    const recent = await tx.teamInvitation.count({where:{workspaceId,createdAt:{gt:new Date(now.getTime()-3600000)}}});
    if (recent >= 30 || await tx.teamInvitation.findFirst({where:{workspaceId,email,createdAt:{gt:new Date(now.getTime()-60000)}}})) throw Error("Rate limited");
    const previous=await tx.teamInvitation.findMany({where:{workspaceId,email,status:"pending",expiresAt:{gt:now}}});
    for(const offer of previous){
      const scope=scopeSchema.parse(JSON.parse(offer.scope));
      if(!scope.some(r=>rows.some(next=>next.shopRecordId===r.shopRecordId)))continue;
      requireScope(scope,manage);
      await tx.teamInvitation.update({where:{id:offer.id},data:{status:"revoked"}});
    }
    const created = await tx.teamInvitation.create({data:{
      workspaceId, email, issuedByAdminId:manage?actor.accountId:null, tokenHash:digest(token), scope:JSON.stringify(rows), expiresAt,
    }});
    await logScope(tx,workspaceId,actor.accountId,email,rows,"invite");
    return {id:created.id,workspaceId,workspace, name:shops.length === 1 ? shops[0].name : null, rows};
  });
  try {
    await send(token, expiresAt, invitation.name,invitation.workspace);
  } catch {
    await db.$transaction(async tx => {
      await tx.teamInvitation.updateMany({where:{id:invitation.id,status:"pending"},data:{status:"revoked"}});
      await logScope(tx,invitation.workspaceId,actor.accountId,email,invitation.rows,"invite","failed");
    });
    throw Error("Delivery unavailable");
  }
}

async function pending(tx:Tx, token:unknown) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const invite=await tx.teamInvitation.findFirst({where:{tokenHash:digest(token),status:"pending",expiresAt:{gt:new Date()}}});
  if(invite?.issuedByAdminId){
    const scope=scopeSchema.parse(JSON.parse(invite.scope));
    if(scope.length!==1 || !await tx.teamAssignment.findFirst({where:{
      workspaceId:invite.workspaceId,shopRecordId:scope[0].shopRecordId,accountId:invite.issuedByAdminId,
      fixedRole:"fixed:admin",roleId:null,overrides:"{}",membership:{role:"member",suspendedAt:null,account:{emailVerifiedAt:{not:null}}},
      OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}],
    }}))return null;
  }
  return invite;
}

export async function canRegisterByInvitation(token:unknown, email:unknown) {
  const recipient = normalizeEmail(email);
  if (!recipient || !token) return false;
  const invitation = await pending(db,token);
  if (!invitation || invitation.email !== recipient) return false;
  // Registration can be closed globally. A stale shop or expired grant must
  // not be enough to open a new account via a still-pending email link.
  try {
    await checkedScope(db,invitation.workspaceId,JSON.parse(invitation.scope));
    return true;
  } catch {
    return false;
  }
}

export async function reviewInvitation(token:unknown,email:string) {
  const invite = await pending(db, token);
  if(!invite || invite.email !== email) return null;
  const scope = await checkedScope(db,invite.workspaceId,JSON.parse(invite.scope));
  const workspace = await db.authWorkspace.findUniqueOrThrow({where:{id:invite.workspaceId},select:{name:true}});
  return {...scope, name:workspace.name, workspaceId:invite.workspaceId, expiresAt:invite.expiresAt, id:invite.id};
}

async function recordResponse(tx:Tx, invitation:TeamInvitation, accountId:string, response:"accepted"|"declined") {
  const {workspaceId,email,id} = invitation;
  const updated = await tx.teamInvitation.updateMany({where:{id,status:"pending",expiresAt:{gt:new Date()}},data:{status:response}});
  if(updated.count !== 1) throw Error("Invalid invitation");
  const {rows} = await checkedScope(tx,workspaceId,JSON.parse(invitation.scope));
  if(response === "accepted") {
    const membership = await tx.authMembership.upsert({
      where:{accountId_workspaceId:{accountId,workspaceId}},
      create:{workspaceId,accountId,role:"member"},
      update:{},
    });
    if(membership.role !== "member" || membership.suspendedAt) throw Error("Suspended");
    for(const row of rows) {
      const {shopRecordId}=row;
      const data=assignmentData(row);
      await tx.teamAssignment.upsert({
        where:{accountId_workspaceId_shopRecordId:{accountId,workspaceId,shopRecordId}},
        create:{accountId,workspaceId,shopRecordId,...data},update:data,
      });
    }
  }
  await logScope(tx,workspaceId,accountId,email,rows,response);
}

export async function answerInvitation(token:unknown, id:string, actor:Pick<AuthSession,"accountId"|"email">, response:"accepted"|"declined") {
  return db.$transaction(async tx => {
    const invitation = await pending(tx,token);
    if(!invitation || invitation.id !== id) return false;
    const {workspaceId,email} = invitation;
    const account = await tx.authAccount.findFirst({where:{id:actor.accountId,email,emailVerifiedAt:{not:null}}});
    const owner = await tx.authMembership.findFirst({where:{accountId:actor.accountId,workspaceId,role:"owner"}});
    if (!account || email !== actor.email || owner) {
      await tx.teamEvent.create({data:{workspaceId,actorId:actor.accountId,target:email,action:"review",result:"denied"}});
      return false;
    }
    await recordResponse(tx,invitation,actor.accountId,response);
    return true;
  });
}

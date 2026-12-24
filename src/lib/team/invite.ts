import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { platformPrisma as db } from "@/lib/db";
import { normalizeEmail } from "@/lib/auth/password";
import type { AuthSession } from "@/lib/auth/store";
import type { Prisma, TeamInvitation } from "@/generated/prisma/client";
import { scopeSchema, summarize, type Scope } from "./scope";

type Tx = Prisma.TransactionClient;
type Actor = Pick<AuthSession, "accountId"|"workspaceId"|"email">;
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
  const templates = roles.map(role => ({...role,updatedAt:role.updatedAt.toISOString()}));
  if (shops.length !== rows.length || rows.some(row => !summarize(row,templates).valid)) throw Error("Invalid scope");
  return {rows, shops, templates};
}

export async function logScope(tx:Tx, workspaceId:string, actorId:string, target:string, rows:Scope, action:string, result="ok") {
  await tx.teamEvent.createMany({data:rows.map(({shopRecordId}) => ({workspaceId,actorId,target,shopRecordId,action,result}))});
}

export async function ownerCheck(tx: Tx, actor:Actor) {
  const owner = await tx.authMembership.findFirst({where:{
    workspaceId:actor.workspaceId, accountId:actor.accountId, role:"owner", suspendedAt:null,
  }});
  if (!owner) throw Error("Owner required");
}

export async function issueInvitation(actor:Actor, emailInput:unknown, input:unknown, send:(token:string, expiresAt:Date, name:string|null)=>Promise<void>) {
  const email = normalizeEmail(emailInput);
  if (!email || email === actor.email) throw Error("Invalid recipient");
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + lifetime * 1000);
  const workspaceId = actor.workspaceId;
  const invitation = await db.$transaction(async tx => {
    await ownerCheck(tx,actor);
    const {shops,rows} = await checkedScope(tx,workspaceId,input);
    const recent = await tx.teamInvitation.count({where:{workspaceId,createdAt:{gt:new Date(now.getTime()-3600000)}}});
    if (recent >= 30 || await tx.teamInvitation.findFirst({where:{workspaceId,email,createdAt:{gt:new Date(now.getTime()-60000)}}})) throw Error("Rate limited");
    await tx.teamInvitation.updateMany({where:{workspaceId,email,status:"pending"},data:{status:"revoked"}});
    const created = await tx.teamInvitation.create({data:{
      workspaceId, email, tokenHash:digest(token), scope:JSON.stringify(rows), expiresAt,
    }});
    await logScope(tx,workspaceId,actor.accountId,email,rows,"invite");
    return {id:created.id, name:shops.length === 1 ? shops[0].name : null, rows};
  });
  try {
    await send(token, expiresAt, invitation.name);
  } catch {
    await db.$transaction(async tx => {
      await tx.teamInvitation.updateMany({where:{id:invitation.id,status:"pending"},data:{status:"revoked"}});
      await logScope(tx,workspaceId,actor.accountId,email,invitation.rows,"invite","failed");
    });
    throw Error("Delivery unavailable");
  }
}

async function pending(tx:Tx, token:unknown) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return tx.teamInvitation.findFirst({where:{tokenHash:digest(token),status:"pending",expiresAt:{gt:new Date()}}});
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
  return {...scope, name:workspace.name, expiresAt:invite.expiresAt, id:invite.id};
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
      const {shopRecordId,roleId,overrides,expiresAt} = row;
      const data = {roleId,overrides:JSON.stringify(overrides),expiresAt:expiresAt ? new Date(expiresAt) : null};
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

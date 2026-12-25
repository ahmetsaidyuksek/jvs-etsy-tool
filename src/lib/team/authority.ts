import "server-only";
import {createHash} from "node:crypto";
import type {Prisma,TeamAssignment} from "@/generated/prisma/client";
import type {AuthSession} from "@/lib/auth/store";
import {assignments} from "./access";

type Tx=Prisma.TransactionClient;
export type Actor=Pick<AuthSession,"accountId"|"workspaceId"|"email"> & Partial<AuthSession>;
export async function ownerCheck(tx:Tx,actor:Actor){
  await tx.authMembership.findFirstOrThrow({where:{
    workspaceId:actor.workspaceId,accountId:actor.accountId,role:"owner",suspendedAt:null,
  }});
}
export async function resolveTeam(tx:Tx,actor:Actor,manage:string|null){
  if(manage===null){
    await ownerCheck(tx,actor);
    return {workspaceId:actor.workspaceId,name:actor.workspaceName};
  }
  if(typeof manage!=="string" || !manage || manage.length>160 || !actor.tokenHash || !actor.version)throw Error("Invalid shop");
  const [access]=await assignments(tx,actor as AuthSession,manage);
  if(!access?.isAdmin || access.shopRecordId!==manage)throw Error("Admin required");
  return {workspaceId:access.workspaceId,name:access.workspace};
}
export function revision(row:TeamAssignment,version?:Date){
  return createHash("sha256").update(JSON.stringify([row.accountId,row.workspaceId,row.shopRecordId,
    row.roleId,row.fixedRole,row.overrides,row.expiresAt,version])).digest("hex");
}
export function requireScope(rows:{shopRecordId:string}[],manage:string|null){
  if(manage!==null && (rows.length!==1 || rows[0].shopRecordId!==manage))throw Error("Outside managed shop");
}

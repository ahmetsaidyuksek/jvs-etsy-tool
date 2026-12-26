import "server-only";
import {createHash} from "node:crypto";
import {z} from "zod";
import {platformPrisma as db} from "../db";
import {normalizeEmail,validLoginPassword,verifyPassword} from "./password";
import {OWNER_ID,reservedOwnerEmail,type AuthSession} from "./store";
import {sendEmailCode,consumeEmailCode,type OtpPurpose} from "./email-otp";
import type {Locale} from "../i18n/config";

function target(session:AuthSession,input:unknown){
  const address=normalizeEmail(input);
  if(!session.emailVerified || !session.hasPassword || !address || address===session.email ||
    !z.email().safeParse(address).success ||
    (address===reservedOwnerEmail()&&session.accountId!==OWNER_ID))return null;
  return address;
}

// The code proves ownership only for this address, account, session and version.
function purpose(s:AuthSession):OtpPurpose{
  const key=createHash("sha256").update(JSON.stringify([s.tokenHash,s.accountId,s.email,s.version])).digest("hex");
  return `change:${key}`;
}
function current(s:AuthSession){
  return {tokenHash:s.tokenHash,workspaceId:s.workspaceId,accountId:s.accountId,
    accountVersion:s.version,expiresAt:{gt:new Date()}};
}
export async function requestEmailChange(session:AuthSession,input:unknown,password:unknown,locale:Locale,
  deliver?:Parameters<typeof sendEmailCode>[3]){
  const address=target(session,input);
  if(!address||!validLoginPassword(password))return "invalid";
  const account=await db.authAccount.findFirst({where:{id:session.accountId,email:session.email,
    emailVerifiedAt:{not:null},sessionVersion:session.version,sessions:{some:current(session)}},select:{passwordHash:true}});
  if(!account?.passwordHash||!await verifyPassword(password,account.passwordHash))return "invalid";
  if(await db.authAccount.findUnique({where:{email:address},select:{id:true}}))return "invalid";
  return sendEmailCode(address,purpose(session),locale,deliver);
}

export async function confirmEmailChange(session:AuthSession,input:unknown,code:unknown){
  const email=target(session,input);
  if(!email || !await consumeEmailCode(email,purpose(session),code))return false;
  return db.$transaction(async tx=>{
    if(await tx.authAccount.findUnique({where:{email},select:{id:true}}))return false;
    const updated=await tx.authAccount.updateMany({
      where:{id:session.accountId,email:session.email,emailVerifiedAt:{not:null},sessionVersion:session.version,
        sessions:{some:current(session)}},
      data:{email,emailVerifiedAt:new Date(),sessionVersion:{increment:1}},
    });
    if(!updated.count)return false;
    const kept=await tx.authSession.updateMany({where:current(session),data:{accountVersion:session.version+1}});
    if(kept.count!==1)throw Error("Session expired");
    await tx.authSession.deleteMany({where:{accountId:session.accountId,accountVersion:{lte:session.version}}});
    return true;
  });
}

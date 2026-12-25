import "server-only";
import { encrypt, decrypt } from "@/lib/crypto";
import { platformPrisma as db } from "@/lib/db";
import type { AuthSession } from "./store";

// Contact information is never an authentication credential.
export function contactPhone(input: unknown) {
  if (typeof input !== "string" || input.length > 36) return null;
  const value = input.trim().replace(/[\s().-]/g,"");
  if (!input.trim()) return "";
  return /^\+[1-9][0-9]{7,14}$/.test(value) ? value : null;
}
export function sealPhone(accountId:string, phone:string) {
  return phone ? encrypt(JSON.stringify({kind:"profile-phone",accountId,phone})) : null;
}
export async function readPhone(session:AuthSession) {
  const row=await db.authAccount.findFirst({
    where:{id:session.accountId,sessionVersion:session.version,sessions:{some:{
      tokenHash:session.tokenHash,accountVersion:session.version,expiresAt:{gt:new Date()},
    }}},select:{phoneEncrypted:true},
  });
  if (!row?.phoneEncrypted) return "";
  const value=JSON.parse(decrypt(row.phoneEncrypted));
  return value.kind==="profile-phone" && value.accountId===session.accountId ? contactPhone(value.phone) ?? "" : "";
}

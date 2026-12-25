import "server-only";
import { platformPrisma as db } from "@/lib/db";
import { requiresEmailVerification, requiresMfa } from "./email-policy";
import { type AuthSession, revokeAllSessions } from "./store";
import { verifyAuthenticatorCode } from "./mfa";
import { readNetwork } from "./sign-in-details";

// Never select an authentication identifier. The WHERE clauses distinguish
// this sign-in from other sessions without putting hashes in the view model.
const metadata = {
  sessionRef:true, deviceType:true, osName:true, browserName:true, signInNetwork:true,
  method: true, createdAt: true, expiresAt: true, mfaVerifiedAt: true, lastActiveAt: true,
} as const;

function activeWhere({accountId,workspaceId,version}:AuthSession) {
  return {
    accountId, workspaceId, accountVersion: version, expiresAt: { gt: new Date() },
    ...(requiresMfa() ? { mfaVerifiedAt: { not: null } } : {}),
    account: {
      sessionVersion: version,
      memberships: { some: { workspaceId, role: "owner", suspendedAt: null } },
      ...(requiresEmailVerification() ? { emailVerifiedAt: { not: null } } : {}),
    },
    OR: [
      { method: "password", account: { passwordHash: { not: "" } } },
      { method: "google", account: { googleSubject: { not: "" } } },
    ],
  };
}
export async function personalSessions(session: AuthSession) {
  const {tokenHash}=session;
  const active=activeWhere(session);
  return db.$transaction(async tx => {
    const current = await tx.authSession.findFirst({ where: { ...active, tokenHash }, select: metadata });
    if (!current) return [];
    const others = await tx.authSession.findMany({
      where: { ...active, tokenHash: { not: tokenHash } }, select: metadata,
      orderBy: [{ lastActiveAt: "desc" }, { createdAt: "desc" }],
    });
    return [current, ...others].map((row, index) => ({
      current: index === 0, ref:row.sessionRef,
      device:row.deviceType==="computer" || row.deviceType==="phone" || row.deviceType==="tablet" ? row.deviceType : null,
      os:row.osName, browser:row.browserName, ...readNetwork(row.signInNetwork),
      method: row.method === "google" ? "google" as const : "password" as const,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      lastActiveAt: row.lastActiveAt,
      mfa: row.mfaVerifiedAt !== null,
    }));
  });
}

export type SessionResult = "ended" | "signedOut" | "invalidCode" | "changed" | "unavailable" | "limited";
const reference = /^(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/;

// "all" is the existing account-wide reset. "others" keeps this token and
// account version valid. Single-session actions never rely on list position.
export async function endSessions(session: AuthSession, target: unknown, code: unknown): Promise<SessionResult> {
  if (typeof target !== "string" || (target !== "all" && target !== "others" && !reference.test(target))) return "changed";
  if (!await verifyAuthenticatorCode(session,code)) return "invalidCode";
  if (target === "all") return await revokeAllSessions(session) ? "signedOut" : "changed";

  return db.$transaction(async tx => {
    const active=activeWhere(session);
    const current=await tx.authSession.findFirst({
      where:{...active, tokenHash:session.tokenHash, mfaVerifiedAt:{not:null}},select:{sessionRef:true},
    });
    if (!current) return "changed";
    const result=await tx.authSession.deleteMany({where:{
      ...active,
      ...(target==="others" ? {tokenHash:{not:session.tokenHash}} : {sessionRef:target}),
    }});
    if (!result.count) return "changed";
    return current.sessionRef===target ? "signedOut" : "ended";
  });
}

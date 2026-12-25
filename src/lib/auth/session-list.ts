import "server-only";
import { platformPrisma as db } from "@/lib/db";
import { requiresEmailVerification, requiresMfa } from "./email-policy";
import type { AuthSession } from "./store";

// Never select an authentication identifier. The WHERE clauses distinguish
// this sign-in from other sessions without putting hashes in the view model.
const metadata = {
  method: true, createdAt: true, expiresAt: true, mfaVerifiedAt: true, lastActiveAt: true,
} as const;

export async function personalSessions(session: AuthSession) {
  const { accountId, workspaceId, version, tokenHash } = session;
  const active = {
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
  return db.$transaction(async tx => {
    const current = await tx.authSession.findFirst({ where: { ...active, tokenHash }, select: metadata });
    if (!current) return [];
    const others = await tx.authSession.findMany({
      where: { ...active, tokenHash: { not: tokenHash } }, select: metadata,
      orderBy: [{ lastActiveAt: "desc" }, { createdAt: "desc" }],
    });
    return [current, ...others].map((row, index) => ({
      current: index === 0,
      method: row.method === "google" ? "google" as const : "password" as const,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      lastActiveAt: row.lastActiveAt,
      mfa: row.mfaVerifiedAt !== null,
    }));
  });
}

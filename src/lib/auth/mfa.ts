import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { Secret, TOTP } from "otpauth";
import { encrypt, decrypt } from "@/lib/crypto";
import { platformPrisma as db } from "@/lib/db";
import { consumeEmailCode } from "./email-otp";
import { requiresMfa } from "./email-policy";
import type { AccountProof, AuthMethod, AuthSession } from "./store";

export const CHALLENGE_COOKIE = "jvs_challenge";
export const CHALLENGE_SECONDS = 600;
const MAX_ATTEMPTS = 5;
const hash = (text: string) => createHash("sha256").update(text).digest("hex");

type SecretBinding = { accountId: string; secret: string };
type Setup = SecretBinding & { codes: string[] };

function newSetup(accountId: string) {
  const secret = new Secret({ size: 20 }).base32;
  const codes = Array.from({ length: 8 }, () => randomBytes(10).toString("hex").match(/.{5}/g)!.join("-"));
  return encrypt(JSON.stringify({ accountId, secret, codes }));
}

function openSecret<T extends SecretBinding = SecretBinding>(accountId: string, encrypted: string): T {
  const value: T = JSON.parse(decrypt(encrypted));
  if (value.accountId !== accountId) throw new Error("Invalid authenticator binding");
  return value;
}

export function authenticator(secret: string, label: string) {
  return new TOTP({ issuer: "JavinSenseStudios", label, secret: Secret.fromBase32(secret), period: 30, digits: 6 });
}

function validStep(secret: string, code: unknown, now: Date) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  const delta = authenticator(secret, "account").validate({ token: code, timestamp: now.getTime(), window: 1 });
  return delta === null ? null : BigInt(Math.floor(now.getTime() / 30000) + delta);
}

export async function beginChallenge(account: AccountProof, method: AuthMethod, next: string) {
  const token = randomBytes(32).toString("base64url");
  const enrolled = await db.authAuthenticator.findUnique({ where: { accountId: account.id }, select: { accountId: true } });
  await db.authChallenge.deleteMany({ where: { expiresAt: { lte: new Date() } } });
  await db.authChallenge.create({ data: {
    tokenHash: hash(token), accountId: account.id, workspaceId: account.workspaceId,
    accountVersion: account.sessionVersion, method, next,
    pendingSecret: enrolled ? null : newSetup(account.id),
    expiresAt: new Date(Date.now() + CHALLENGE_SECONDS * 1000),
  } });
  return token;
}

async function findChallenge(token: string | undefined) {
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  const row = await db.authChallenge.findUnique({
    where: { tokenHash: hash(token) },
    include: { account: { select: { email: true, emailVerifiedAt: true, sessionVersion: true, authenticator: true } } },
  });
  if (!row || row.expiresAt <= new Date() || row.attempts >= MAX_ATTEMPTS ||
    row.accountVersion !== row.account.sessionVersion || (row.method !== "google" && row.method !== "password")) return null;
  return row;
}

export async function challengeView(token: string | undefined) {
  const row = await findChallenge(token);
  if (!row) return null;
  const email = row.account.email;
  if (!row.account.emailVerifiedAt) return { stage: "email" as const, email };
  if (row.pendingSecret) {
    const { secret, codes } = openSecret<Setup>(row.accountId, row.pendingSecret);
    return { stage: "setup" as const, email, secret, codes };
  }
  const receipt = await db.authRateLimit.findUnique({ where: { key: recoveryKey(row) } });
  return { stage: "login" as const, email, recoveryVerified: !!receipt && receipt.expiresAt > new Date() };
}

export async function confirmChallengeEmail(token: string | undefined, code: unknown) {
  const row = await findChallenge(token);
  if (!row || row.account.emailVerifiedAt || !await consumeEmailCode(row.account.email, "verify", code)) return false;
  return db.$transaction(async tx => {
    const verified = await tx.authAccount.updateMany({
      where: { id: row.accountId, email: row.account.email, sessionVersion: row.accountVersion, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date(), sessionVersion: { increment: 1 } },
    });
    if (!verified.count) return false;
    await tx.authSession.deleteMany({ where: { accountId: row.accountId } });
    await tx.authChallenge.update({ where: { tokenHash: row.tokenHash }, data: { accountVersion: { increment: 1 } } });
    return true;
  });
}

type Challenge = NonNullable<Awaited<ReturnType<typeof findChallenge>>>;
async function reserveAttempt(row: Challenge) {
  const result = await db.authChallenge.updateMany({
    where: { tokenHash: row.tokenHash, accountVersion: row.accountVersion, attempts: { lt: MAX_ATTEMPTS },
      pendingSecret: row.pendingSecret, expiresAt: { gt: new Date() } },
    data: { attempts: { increment: 1 } },
  });
  return result.count === 1;
}

const recoveryKey = (row: Challenge) => "otp:verified-recovery:" + row.tokenHash;

export async function confirmRecoveryEmail(token: string | undefined, code: unknown) {
  const row = await findChallenge(token);
  if (!row?.account.emailVerifiedAt || !row.account.authenticator || row.pendingSecret) return false;
  return consumeEmailCode(row.account.email, `recover:${row.tokenHash}`, code, new Date(), recoveryKey(row));
}

/** Redeem a backup code only after the primary sign-in. Keep the old device
 * registered until the replacement is confirmed, even if setup is abandoned. */
export async function recoverChallenge(token: string | undefined, code: unknown) {
  const row = await findChallenge(token);
  const factor = row?.account.authenticator;
  if (!row || !factor || !row.account.emailVerifiedAt || row.pendingSecret || !await reserveAttempt(row)) return false;
  if (typeof code !== "string" || !/^[a-f0-9]{5}(-[a-f0-9]{5}){3}$/i.test(code)) return false;
  const hashes: string[] = JSON.parse(factor.recoveryHashes);
  const used = hash(code.toLowerCase());
  if (!hashes.includes(used)) return false;
  return db.$transaction(async tx => {
    const verified = await tx.authRateLimit.deleteMany({
      where: { key: recoveryKey(row), expiresAt: { gt: new Date() } },
    });
    if (!verified.count) return false;
    const consumed = await tx.authAuthenticator.updateMany({
      where: { accountId: row.accountId, recoveryHashes: factor.recoveryHashes },
      data: { recoveryHashes: JSON.stringify(hashes.filter(value => value !== used)) },
    });
    if (!consumed.count) return false;
    await prepareReplacement(tx, row);
    return true;
  });
}

async function prepareReplacement(tx: import("@/generated/prisma/client").Prisma.TransactionClient, row: Challenge) {
    await tx.authAccount.update({ where: { id: row.accountId, sessionVersion: row.accountVersion }, data: { sessionVersion: { increment: 1 } } });
    await tx.authSession.deleteMany({ where: { accountId: row.accountId } });
    await tx.authChallenge.update({
      where: { tokenHash: row.tokenHash, expiresAt: { gt: new Date() } },
      data: { pendingSecret: newSetup(row.accountId), accountVersion: { increment: 1 }, attempts: 0 },
    });
}

export async function finishChallenge(token: string | undefined, code: unknown) {
  const row = await findChallenge(token);
  if (!row || !row.account.emailVerifiedAt || !await reserveAttempt(row)) return null;
  const { accountId, accountVersion, pendingSecret, workspaceId } = row;
  const encrypted = pendingSecret ?? row.account.authenticator?.secret;
  if (!encrypted) return null;
  const { secret } = openSecret(accountId, encrypted);
  const now = new Date();
  const lastStep = validStep(secret, code, now);
  if (lastStep === null) return null;
  return db.$transaction(async tx => {
    const removed = await tx.authChallenge.deleteMany({
      where: { tokenHash: row.tokenHash, accountVersion, pendingSecret, expiresAt: { gt: new Date() } },
    });
    if (!removed.count) return null;
    let sessionVersion = accountVersion;
    if (pendingSecret) {
      // Invalidate competing setup challenges and all previous sessions.
      const updated = await tx.authAccount.updateMany({
        where: { id: accountId, sessionVersion, emailVerifiedAt: { not: null } },
        data: { sessionVersion: { increment: 1 } },
      });
      if (!updated.count) return null;
      sessionVersion++;
      const data = {
        secret: encrypt(JSON.stringify({ accountId, secret })), lastStep,
        recoveryHashes: JSON.stringify(openSecret<Setup>(accountId, pendingSecret).codes.map(hash)), createdAt: now,
      };
      await tx.authAuthenticator.upsert({ where: { accountId }, create: { accountId, ...data }, update: data });
      await tx.authSession.deleteMany({ where: { accountId } });
      await tx.authChallenge.deleteMany({ where: { accountId } });
    } else {
      const accepted = await tx.authAuthenticator.updateMany({
        where: { accountId, secret: encrypted, lastStep: { lt: lastStep },
          account: { sessionVersion, emailVerifiedAt: { not: null } } },
        data: { lastStep },
      });
      if (!accepted.count) return null;
    }
    return { account: { id: accountId, sessionVersion, workspaceId }, method: row.method as AuthMethod, next: row.next, verifiedAt: now };
  });
}

/** Require a fresh, single-use authenticator code for a sensitive mutation. */
export async function verifySensitiveAction(session: AuthSession, code: unknown): Promise<boolean> {
  if (!requiresMfa()) return true;
  return verifyAuthenticatorCode(session, code);
}

export async function verifyAuthenticatorCode(session: AuthSession, code: unknown): Promise<boolean> {
  if (!session.mfaVerifiedAt || !session.emailVerified) return false;
  const accountId = session.accountId;
  const factor = await db.authAuthenticator.findUnique({ where: { accountId }, select: { secret: true } });
  if (!factor) return false;
  const now = new Date();
  const lastStep = validStep(openSecret(accountId, factor.secret).secret, code, now);
  if (lastStep === null) return false;
  const result = await db.authAuthenticator.updateMany({
    where: { accountId, secret: factor.secret, lastStep: { lt: lastStep },
      account: { sessionVersion: session.version, emailVerifiedAt: { not: null },
        sessions: { some: { tokenHash: session.tokenHash, expiresAt: { gt: now }, mfaVerifiedAt: { not: null } } } } },
    data: { lastStep },
  });
  return result.count === 1;
}

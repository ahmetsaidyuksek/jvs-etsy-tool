import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { OWNER_PRINCIPAL, OWNER_WORKSPACE_ID } from "@/lib/workspace";
import { SESSION_MAX_AGE, signSessionToken, verifySessionEnvelope, isAuthConfigured } from "@/lib/session-token";
import { hashPassword, normalizeEmail, validLoginPassword, validPassword, verifyBootstrapPassword, verifyPassword } from "./password";

export const OWNER_ID = OWNER_WORKSPACE_ID;
export type AuthMethod = "password" | "google";
export type AuthSession = typeof OWNER_PRINCIPAL & {
  email: string;
  googleEmail: string | null;
  googleLinked: boolean;
  version: number;
  tokenHash: string;
  method: AuthMethod;
  createdAt: Date;
};
type AccountProof = { id: string; sessionVersion: number };

export function getOwner() {
  return prisma.authAccount.findUnique({ where: { id: OWNER_ID } });
}
const digest = (id: string) => createHash("sha256").update(id).digest("hex");

export async function setupOwner(emailInput: unknown, bootstrap: unknown, password: unknown, confirmation: unknown): Promise<AccountProof | null> {
  const email = normalizeEmail(emailInput);
  if (!isAuthConfigured() || !email || !validPassword(password) || password !== confirmation ||
      !verifyBootstrapPassword(bootstrap) || await getOwner()) return null;
  const passwordHash = await hashPassword(password);
  try {
    // A fixed primary key makes concurrent setup attempts mutually exclusive.
    return await prisma.authAccount.create({ data: { id: OWNER_ID, email, passwordHash }, select: { id: true, sessionVersion: true } });
  } catch (error) {
    if (await getOwner()) return null;
    throw error;
  }
}

export async function authenticateOwner(emailInput: unknown, password: unknown): Promise<AccountProof | null> {
  if (!isAuthConfigured() || !validLoginPassword(password)) return null;
  const email = normalizeEmail(emailInput);
  const owner = await getOwner();
  const valid = await verifyPassword(password, owner && email === owner.email ? owner.passwordHash : null);
  return owner && valid && email === owner.email ? { id: owner.id, sessionVersion: owner.sessionVersion } : null;
}

export async function authenticateGoogle(subject: string): Promise<AccountProof | null> {
  const owner = await getOwner();
  return owner && owner.googleSubject === subject ? { id: owner.id, sessionVersion: owner.sessionVersion } : null;
}

export function canLinkGoogle(session: AuthSession | null, now = new Date()): boolean {
  return !!session && session.method === "password" && now.getTime() - session.createdAt.getTime() < 15 * 60 * 1000;
}

export async function linkGoogle(session: AuthSession, subject: string, email: string): Promise<boolean> {
  if (!canLinkGoogle(session) || !subject || subject.length > 255 || !normalizeEmail(email)) return false;
  // Never auto-link by email and never overwrite a different linked Google identity.
  const result = await prisma.authAccount.updateMany({
    where: { id: OWNER_ID, sessionVersion: session.version, sessions: { some: { tokenHash: session.tokenHash, method: "password", accountVersion: session.version, expiresAt: { gt: new Date() } } }, OR: [{ googleSubject: null }, { googleSubject: subject }] },
    data: { googleSubject: subject, googleEmail: email },
  });
  return result.count === 1;
}

export async function issueSession(account: AccountProof, method: AuthMethod): Promise<string | null> {
  if (account.id !== OWNER_ID || !isAuthConfigured()) return null;
  const sessionId = randomBytes(32).toString("base64url");
  const token = await signSessionToken(sessionId);
  if (!token) return null;
  const now = new Date();
  await prisma.authSession.create({ data: { tokenHash: digest(sessionId), accountId: OWNER_ID, accountVersion: account.sessionVersion, method, expiresAt: new Date(now.getTime() + SESSION_MAX_AGE * 1000) } });
  // Housekeeping only targets expired authentication data.
  await Promise.allSettled([
    prisma.authSession.deleteMany({ where: { expiresAt: { lte: now } } }),
    prisma.authRateLimit.deleteMany({ where: { expiresAt: { lte: now } } }),
  ]);
  return token;
}

export async function verifyDatabaseSession(token: string | null | undefined): Promise<AuthSession | null> {
  const envelope = await verifySessionEnvelope(token);
  if (!envelope) return null;
  const row = await prisma.authSession.findUnique({ where: { tokenHash: digest(envelope.sessionId) }, include: { account: { select: { id: true, email: true, googleSubject: true, googleEmail: true, sessionVersion: true } } } });
  if (!row || row.accountId !== OWNER_ID || row.account.id !== OWNER_ID || row.expiresAt <= new Date() ||
      row.accountVersion !== row.account.sessionVersion || (row.method === "google" && !row.account.googleSubject) || (row.method !== "password" && row.method !== "google")) return null;
  return { ...OWNER_PRINCIPAL, email: row.account.email, googleEmail: row.account.googleEmail,
    googleLinked: row.account.googleSubject !== null, version: row.accountVersion, tokenHash: row.tokenHash, method: row.method, createdAt: row.createdAt };
}

export async function revokeSession(token: string | undefined | null): Promise<void> {
  const envelope = await verifySessionEnvelope(token);
  if (envelope) await prisma.authSession.deleteMany({ where: { tokenHash: digest(envelope.sessionId), accountId: OWNER_ID } });
}

export async function revokeAllSessions(session: AuthSession): Promise<boolean> {
  const result = await prisma.authAccount.updateMany({ where: { id: OWNER_ID, sessionVersion: session.version }, data: { sessionVersion: { increment: 1 } } });
  if (result.count) await prisma.authSession.deleteMany({ where: { accountId: OWNER_ID, accountVersion: { lte: session.version } } });
  return result.count === 1;
}

export async function changeOwnerPassword(session: AuthSession, oldPassword: unknown, newPassword: unknown, confirm: unknown): Promise<AccountProof | null> {
  if (!validLoginPassword(oldPassword) || !validPassword(newPassword) || newPassword !== confirm) return null;
  const owner = await getOwner();
  if (!owner || owner.sessionVersion !== session.version || !await verifyPassword(oldPassword, owner.passwordHash)) return null;
  const passwordHash = await hashPassword(newPassword);
  const result = await prisma.authAccount.updateMany({ where: { id: OWNER_ID, sessionVersion: session.version, passwordHash: owner.passwordHash },
    data: { passwordHash, sessionVersion: { increment: 1 } } });
  if (!result.count) return null;
  await prisma.authSession.deleteMany({ where: { accountId: OWNER_ID, accountVersion: { lte: session.version } } });
  return { id: OWNER_ID, sessionVersion: session.version + 1 };
}

/** Account-wide cap plus a pseudonymous IP cap; checked before expensive password hashing. */
export async function allowAuthAttempt(ip: string, now = new Date()): Promise<boolean> {
  const secret = process.env.SESSION_SECRET;
  if (!secret || !isAuthConfigured()) return false;
  const windowMs = 10 * 60 * 1000;
  const bucket = Math.floor(now.getTime() / windowMs);
  const expiresAt = new Date((bucket + 1) * windowMs);
  function hit(key: string) {
    return prisma.authRateLimit.upsert({ where: { key }, create: { key, expiresAt }, update: { count: { increment: 1 } } });
  }
  const global = await hit("global:" + bucket);
  if (global.count === 1) await prisma.authRateLimit.deleteMany({ where: { expiresAt: { lte: now } } });
  if (global.count > 60) return false;
  const ipHash = createHmac("sha256", secret).update("rate-limit:" + ip.slice(0, 256)).digest("hex");
  const local = await hit("ip:" + bucket + ":" + ipHash);
  return local.count <= 12;
}

export async function unlinkGoogle(session: AuthSession): Promise<AccountProof | null> {
  if (!canLinkGoogle(session)) return null;
  const result = await prisma.authAccount.updateMany({
    where: { id: OWNER_ID, sessionVersion: session.version, googleSubject: { not: null } },
    data: { googleSubject: null, googleEmail: null, sessionVersion: { increment: 1 } },
  });
  if (!result.count) return null;
  await prisma.authSession.deleteMany({ where: { accountId: OWNER_ID, accountVersion: { lte: session.version } } });
  return { id: OWNER_ID, sessionVersion: session.version + 1 };
}

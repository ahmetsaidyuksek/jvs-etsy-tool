import "server-only";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { OWNER_WORKSPACE_ID } from "@/lib/workspace";
import { SESSION_MAX_AGE, signSessionToken, verifySessionEnvelope, isAuthConfigured } from "@/lib/session-token";
import { hashPassword, hashBootstrapPassword, normalizeEmail, validLoginPassword, validPassword, verifyBootstrapPassword, verifyPassword } from "./password";
import { consumeEmailCode } from "./email-otp";
import { requiresEmailVerification, needsEmailVerification } from "./email-policy";
import { personNames, fullName, splitDisplayName, profileNames, type PersonNames } from "./profile";

export const OWNER_ID = OWNER_WORKSPACE_ID;
export type AuthMethod = "password" | "google";
export type AccountProof = { id: string; sessionVersion: number; workspaceId: string };
export type AuthSession = {
  sub: string;
  accountId: string;
  workspaceId: string;
  workspaceName: string;
  role: "owner";
  email: string;
  displayName: string | null;
  firstName: string;
  lastName: string;
  emailVerified: boolean;
  googleEmail: string | null;
  googleLinked: boolean;
  hasPassword: boolean;
  version: number;
  tokenHash: string;
  method: AuthMethod;
  createdAt: Date;
  legacyAccess: boolean;
};
const digest = (id: string) => createHash("sha256").update(id).digest("hex");
const randomId = () => randomUUID();
export function getOwner() { return prisma.authAccount.findUnique({ where: { id: OWNER_ID } }); }
export function reservedOwnerEmail() { return normalizeEmail(process.env.AUTH_OWNER_EMAIL); }

/** Signup is an explicit staging feature. Commercial/public registration stays closed
 * until every business data path and payment/verification flow is ready. */
export async function canRegister(): Promise<boolean> {
  const staging = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "preview";
  const local = !process.env.VERCEL_ENV || process.env.VERCEL_ENV === "development";
  return isAuthConfigured() && (staging || local) && !!(emptyOwnerSignupFlag() || reservedOwnerEmail() || await getOwner());
}

function displayName(input: unknown, email: string): string {
  const name = typeof input === "string" ? input.trim().replace(/[\u0000-\u001f\u007f]/g, "") : "";
  return (name || email.split("@")[0]).slice(0, 80);
}

async function proofFor(account: { id: string; sessionVersion: number }): Promise<AccountProof | null> {
  const membership = await prisma.authMembership.findFirst({ where: { accountId: account.id, role: "owner" }, orderBy: { createdAt: "asc" } });
  if (!membership) return null;
  // No one except the preserved owner account may enter the legacy workspace.
  if ((membership.workspaceId === OWNER_WORKSPACE_ID) !== (account.id === OWNER_ID)) return null;
  return { id: account.id, sessionVersion: account.sessionVersion, workspaceId: membership.workspaceId };
}

/** One-time migration through the regular login form. No owner setup UI.
 * Only the explicitly reserved email and prior site password may claim existing data. */
async function claimLegacyOwner(email: string, password: string): Promise<AccountProof | null> {
  if (reservedOwnerEmail() !== email || !verifyBootstrapPassword(password) || await getOwner()) return null;
  const passwordHash = await hashBootstrapPassword(password);
  try {
    const account = await prisma.$transaction(async tx => {
      if (await tx.authAccount.findUnique({ where: { id: OWNER_ID } })) return null;
      if (await tx.authAccount.findUnique({ where: { email } })) return null;
      const owner = await tx.authAccount.create({ data: { id: OWNER_ID, email, passwordHash, displayName: displayName(null,email) } });
      await tx.authMembership.create({ data: { accountId: OWNER_ID, workspaceId: OWNER_WORKSPACE_ID, role: "owner" } });
      return owner;
    });
    return account ? proofFor(account) : null;
  } catch (error) {
    if (await getOwner()) return null;
    throw error;
  }
}

export async function authenticateAccount(emailInput: unknown, password: unknown): Promise<AccountProof | null> {
  if (!isAuthConfigured() || !validLoginPassword(password)) return null;
  const email = normalizeEmail(emailInput);
  const account = email ? await prisma.authAccount.findUnique({ where: { email } }) : null;
  if (!account && email === reservedOwnerEmail() && email) {
    const claimed = await claimLegacyOwner(email, password);
    if (claimed) return claimed;
  }
  const valid = await verifyPassword(password, account?.passwordHash || null);
  return account && valid ? proofFor(account) : null;
}

async function createWorkspaceAccount(input: { email: string; name: string; passwordHash: string; googleSubject?: string; googleEmail?: string; verifiedEmail?: boolean; names?: PersonNames }): Promise<AccountProof | null> {
  // Protect the reserved existing workspace even if an email is used maliciously.
  if (!await canRegister() || input.email === reservedOwnerEmail()) return null;
  const id = randomId();
  const workspaceId = randomId();
  try {
    return await prisma.$transaction(async tx => {
      if (await tx.authAccount.findUnique({ where: { email: input.email } })) return null;
      const account = await tx.authAccount.create({ data: {
        id, email: input.email, displayName: input.name, firstName:input.names?.firstName ?? null, lastName:input.names?.lastName ?? null, passwordHash: input.passwordHash,
        googleSubject: input.googleSubject, googleEmail: input.googleEmail,
        emailVerifiedAt: input.googleSubject || input.verifiedEmail ? new Date() : null,
      } });
      await tx.authWorkspace.create({ data: { id: workspaceId, name: input.name } });
      await tx.authMembership.create({ data: { accountId: id, workspaceId, role: "owner" } });
      return { id, sessionVersion: account.sessionVersion, workspaceId };
    });
  } catch (error) {
    if (await prisma.authAccount.findUnique({ where: { email: input.email } })) return null;
    throw error;
  }
}


/** Only after the explicitly approved empty Preview reset may the first account
 * sign up through the normal registration form without the old site password.
 * Never permit this when any existing business row would become accessible. */
function emptyOwnerSignupFlag(): boolean {
  const environment = process.env.VERCEL_ENV;
  const staging = environment === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "preview";
  const local = !environment || environment === "development";
  return (staging || local) && process.env.AUTH_EMPTY_OWNER_SIGNUP === "1";
}
function emptyOwnerSignupEnabled(email: string): boolean {
  const reserved = reservedOwnerEmail();
  return emptyOwnerSignupFlag() && (!reserved || reserved === email);
}

async function createEmptyOwner(input: { email: string; name: string; passwordHash: string; googleSubject?: string; googleEmail?: string; verifiedEmail?: boolean; names?: PersonNames }): Promise<AccountProof | null> {
  if (!emptyOwnerSignupEnabled(input.email) || !await canRegister()) return null;
  const model = (prisma as unknown as { _runtimeDataModel?: { models?: Record<string, unknown> } })._runtimeDataModel;
  const tables = Object.keys(model?.models ?? {}).filter(name => !name.startsWith("Auth"));
  if (!tables.length || tables.some(name => !/^[A-Za-z][A-Za-z0-9]*$/.test(name))) return null;
  try {
    return await prisma.$transaction(async tx => {
      if (await tx.authAccount.findUnique({ where: { id: OWNER_ID } }) ||
          await tx.authAccount.findUnique({ where: { email: input.email } }) ||
          await tx.authMembership.findFirst({ where: { workspaceId: OWNER_WORKSPACE_ID } })) return null;
      const check = await tx.$queryRawUnsafe<{ hasData: number | bigint }[]>("SELECT CASE WHEN " +
        tables.map(name => 'EXISTS (SELECT 1 FROM "' + name + '" LIMIT 1)').join(" OR ") + " THEN 1 ELSE 0 END AS hasData");
      if (check.length !== 1 || Number(check[0].hasData) !== 0) return null;
      const account = await tx.authAccount.create({ data: {
        id: OWNER_ID, email: input.email, displayName: input.name, firstName:input.names?.firstName ?? null, lastName:input.names?.lastName ?? null, passwordHash: input.passwordHash,
        googleSubject:input.googleSubject, googleEmail:input.googleEmail, emailVerifiedAt:input.googleSubject || input.verifiedEmail ? new Date() : null,
      } });
      await tx.authMembership.create({ data: { accountId:OWNER_ID, workspaceId:OWNER_WORKSPACE_ID, role:"owner" } });
      await tx.authWorkspace.update({ where: { id: OWNER_WORKSPACE_ID }, data: { name:input.name } });
      return { id: account.id, sessionVersion: account.sessionVersion, workspaceId: OWNER_WORKSPACE_ID };
    });
  } catch(error) {
    if (await getOwner()) return null;
    throw error;
  }
}

export async function registerAccount(emailInput: unknown, nameInput: unknown, password: unknown, confirm: unknown, code?: unknown): Promise<AccountProof | null> {
  const email = normalizeEmail(emailInput);
  if (!email || !validPassword(password) || password !== confirm || !await canRegister()) return null;
  if (await prisma.authAccount.findUnique({where:{email}})) return null;
  const verifiedEmail = requiresEmailVerification();
  if (verifiedEmail && !await consumeEmailCode(email, "register", code)) return null;
  const passwordHash = await hashPassword(password);
  const names=typeof nameInput==="object"&&nameInput!==null?personNames((nameInput as PersonNames).firstName,(nameInput as PersonNames).lastName):splitDisplayName(displayName(nameInput,email));
  if(!names)return null;
  const input={email,name:fullName(names),names,passwordHash,verifiedEmail};
  if (emptyOwnerSignupEnabled(email) && !await getOwner()) {
    const first = await createEmptyOwner(input);
    if (first) return first;
    if (!await getOwner()) return null;
  }
  return createWorkspaceAccount(input);
}

/** Google can create a new isolated account, not claim the legacy workspace or
 * automatically merge into an existing email/password account. */
export async function authenticateGoogle(subject: string, verifiedEmail?: string): Promise<AccountProof | null> {
  if (!subject || subject.length > 255 || !isAuthConfigured()) return null;
  const linked = await prisma.authAccount.findUnique({ where: { googleSubject: subject } });
  if (linked) return proofFor(linked);
  const email = normalizeEmail(verifiedEmail);
  if (!email || !await canRegister() || await prisma.authAccount.findUnique({ where: { email } })) return null;
  const input={email,name:displayName(null,email),passwordHash:"",googleSubject:subject,googleEmail:email};
  if (emptyOwnerSignupEnabled(email) && !await getOwner()) {
    const first = await createEmptyOwner(input);
    if (first) return first;
    if (!await getOwner()) return null;
  }
  return createWorkspaceAccount(input);
}

export function canLinkGoogle(session: AuthSession | null, now = new Date()): boolean {
  return !!session && !needsEmailVerification(session) && session.method === "password" && now.getTime() - session.createdAt.getTime() < 15 * 60 * 1000;
}
export function canSetFirstPassword(session: AuthSession, now = new Date()): boolean {
  return !session.hasPassword && session.method === "google" && now.getTime() - session.createdAt.getTime() < 15 * 60 * 1000;
}
export async function linkGoogle(session: AuthSession, subject: string, email: string): Promise<boolean> {
  if (!canLinkGoogle(session) || !subject || subject.length > 255 || !normalizeEmail(email)) return false;
  const existing = await prisma.authAccount.findUnique({ where: { googleSubject: subject } });
  if (existing && existing.id !== session.accountId) return false;
  try {
    const result = await prisma.authAccount.updateMany({
      where: { id: session.accountId, sessionVersion: session.version, sessions: { some: { tokenHash: session.tokenHash, method: "password", accountVersion: session.version, expiresAt: { gt: new Date() } } }, OR: [{ googleSubject: null }, { googleSubject: subject }] },
      data: { googleSubject: subject, googleEmail: email },
    });
    return result.count === 1;
  } catch { return false; }
}
export async function issueSession(account: AccountProof, method: AuthMethod): Promise<string | null> {
  if (!isAuthConfigured()) return null;
  const validMember = await prisma.authMembership.findUnique({ where: { accountId_workspaceId: { accountId: account.id, workspaceId: account.workspaceId } } });
  if (!validMember || validMember.role !== "owner" || ((account.workspaceId === OWNER_WORKSPACE_ID) !== (account.id === OWNER_ID))) return null;
  const sessionId = randomBytes(32).toString("base64url");
  const token = await signSessionToken(sessionId, account.id, account.workspaceId);
  if (!token) return null;
  const now = new Date();
  await prisma.authSession.create({ data: { tokenHash: digest(sessionId), accountId: account.id, workspaceId: account.workspaceId, accountVersion: account.sessionVersion, method, expiresAt: new Date(now.getTime() + SESSION_MAX_AGE * 1000) } });
  await Promise.allSettled([
    prisma.authSession.deleteMany({ where: { expiresAt: { lte: now } } }),
    prisma.authRateLimit.deleteMany({ where: { expiresAt: { lte: now } } }),
  ]);
  return token;
}

export async function verifyDatabaseSession(token: string | null | undefined): Promise<AuthSession | null> {
  const envelope = await verifySessionEnvelope(token);
  if (!envelope) return null;
  const row = await prisma.authSession.findUnique({ where: { tokenHash: digest(envelope.sessionId) }, include: { account: { select: {
    id:true, email:true, displayName:true, firstName:true, lastName:true, emailVerifiedAt:true, passwordHash:true, googleSubject:true, googleEmail:true, sessionVersion:true,
    memberships:{where:{workspaceId:envelope.workspaceId,role:"owner"},include:{workspace:true}}
  } } } });
  const member = row?.account.memberships[0];
  if (!row || !member || row.accountId !== envelope.accountId || row.account.id !== envelope.accountId || row.workspaceId !== envelope.workspaceId ||
      member.workspaceId !== envelope.workspaceId || row.expiresAt <= new Date() || row.accountVersion !== row.account.sessionVersion ||
      (row.method === "google" && !row.account.googleSubject) || (row.method === "password" && !row.account.passwordHash) ||
      (row.method !== "password" && row.method !== "google") || ((row.workspaceId === OWNER_WORKSPACE_ID) !== (row.accountId === OWNER_ID))) return null;
  return { sub: row.accountId, accountId: row.accountId, workspaceId: row.workspaceId, workspaceName: member.workspace.name, role: "owner",
    email: row.account.email, displayName: row.account.displayName, ...profileNames(row.account), emailVerified: !!row.account.emailVerifiedAt,
    googleEmail: row.account.googleEmail, googleLinked: !!row.account.googleSubject, hasPassword: !!row.account.passwordHash,
    version: row.accountVersion, tokenHash: row.tokenHash, method: row.method, createdAt: row.createdAt,
    legacyAccess: row.accountId === OWNER_ID && row.workspaceId === OWNER_WORKSPACE_ID };
}

export async function revokeSession(token: string | undefined | null): Promise<void> {
  const envelope = await verifySessionEnvelope(token);
  if (envelope) await prisma.authSession.deleteMany({ where: { tokenHash: digest(envelope.sessionId), accountId: envelope.accountId, workspaceId: envelope.workspaceId } });
}
export async function revokeAllSessions(session: AuthSession): Promise<boolean> {
  const result = await prisma.authAccount.updateMany({ where: { id: session.accountId, sessionVersion: session.version }, data: { sessionVersion: { increment: 1 } } });
  if (result.count) await prisma.authSession.deleteMany({ where: { accountId: session.accountId, accountVersion: { lte: session.version } } });
  return result.count === 1;
}

export async function changeAccountPassword(session: AuthSession, oldPassword: unknown, newPassword: unknown, confirm: unknown): Promise<AccountProof | null> {
  if (!validPassword(newPassword) || newPassword !== confirm) return null;
  const account = await prisma.authAccount.findUnique({ where: { id: session.accountId } });
  if (!account || account.sessionVersion !== session.version) return null;
  if (account.passwordHash) {
    if (!validLoginPassword(oldPassword) || !await verifyPassword(oldPassword, account.passwordHash)) return null;
  } else if (!canSetFirstPassword(session)) return null;
  const passwordHash = await hashPassword(newPassword);
  const result = await prisma.authAccount.updateMany({ where: { id: session.accountId, sessionVersion: session.version, passwordHash: account.passwordHash },
    data: { passwordHash, sessionVersion: { increment: 1 } } });
  if (!result.count) return null;
  await prisma.authSession.deleteMany({ where: { accountId: session.accountId, accountVersion: { lte: session.version } } });
  return { id: session.accountId, sessionVersion: session.version + 1, workspaceId: session.workspaceId };
}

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
  if (!canLinkGoogle(session) || !session.hasPassword) return null;
  const result = await prisma.authAccount.updateMany({
    where: { id: session.accountId, sessionVersion: session.version, googleSubject: { not: null } },
    data: { googleSubject: null, googleEmail: null, sessionVersion: { increment: 1 } },
  });
  if (!result.count) return null;
  await prisma.authSession.deleteMany({ where: { accountId: session.accountId, accountVersion: { lte: session.version } } });
  return { id: session.accountId, sessionVersion: session.version + 1, workspaceId: session.workspaceId };
}

export async function verifyAccountEmail(session: AuthSession, code: unknown): Promise<AccountProof | null> {
  if (session.emailVerified || !await consumeEmailCode(session.email,"verify",code)) return null;
  return prisma.$transaction(async tx => {
    const updated = await tx.authAccount.updateMany({where:{id:session.accountId,email:session.email,sessionVersion:session.version,emailVerifiedAt:null},data:{emailVerifiedAt:new Date(),sessionVersion:{increment:1}}});
    if (!updated.count) return null;
    await tx.authSession.deleteMany({where:{accountId:session.accountId,accountVersion:{lte:session.version}}});
    return {id:session.accountId,sessionVersion:session.version+1,workspaceId:session.workspaceId};
  });
}

export async function resetPasswordWithCode(emailInput: unknown, code: unknown, password: unknown, confirm: unknown): Promise<boolean> {
  const email = normalizeEmail(emailInput);
  if (!email || !validPassword(password) || password !== confirm) return false;
  const account = await prisma.authAccount.findUnique({where:{email}});
  if (!account || !await consumeEmailCode(email,"reset",code)) return false;
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async tx => {
    const updated = await tx.authAccount.updateMany({where:{id:account.id,sessionVersion:account.sessionVersion,email},data:{passwordHash,emailVerifiedAt:new Date(),sessionVersion:{increment:1}}});
    if (!updated.count) return false;
    await tx.authSession.deleteMany({where:{accountId:account.id,accountVersion:{lte:account.sessionVersion}}});
    return true;
  });
}

/** Only the caller's verified session may change its own profile names. */
export async function updateAccountNames(session:AuthSession,first:unknown,last:unknown):Promise<boolean> {
  const names=personNames(first,last);
  if(!names || needsEmailVerification(session))return false;
  const updated=await prisma.authAccount.updateMany({where:{id:session.accountId,sessionVersion:session.version,sessions:{some:{tokenHash:session.tokenHash,accountVersion:session.version,expiresAt:{gt:new Date()}}}},data:{...names,displayName:fullName(names)}});
  return updated.count===1;
}

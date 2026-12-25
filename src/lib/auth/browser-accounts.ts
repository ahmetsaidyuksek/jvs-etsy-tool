import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { cache } from "react";
import { EncryptJWT, jwtDecrypt } from "jose";
import { cookies } from "next/headers";
import { platformPrisma as db } from "@/lib/db";
import { authKey, SESSION_COOKIE, SESSION_MAX_AGE, signSessionToken, verifySessionEnvelope } from "@/lib/session-token";
import { restoreShopSelection, SHOP_VIEW_COOKIE } from "@/lib/etsy/shop-view";
import { needsEmailVerification, requiresMfa } from "./email-policy";
import { profileNames } from "./profile";
import { CHALLENGE_COOKIE } from "./mfa";
import { GOOGLE_FLOW_COOKIE, GOOGLE_FLOW_PATH } from "./google";
import { OWNER_ID, verifyRequestSession, type AuthSession } from "./store";

type Store = Awaited<ReturnType<typeof cookies>>;
const SAVED = "jvs_browser_accounts";
const MARKER = "jvs_account_change";
const PURPOSE = "browser-accounts-v1";
const options = { path: "/", httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", maxAge: SESSION_MAX_AGE };
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const ref = (id: string) => hash("browser-choice:" + id).slice(0, 32);

// Only the server can open this cookie. Store the original random session IDs,
// never passwords, profile data, permissions or new grants to an account.
export async function sealAccounts(ids: string[]) {
  const key = await authKey(PURPOSE);
  if (!key) throw Error("Authentication unavailable");
  const value = await new EncryptJWT({ ids }).setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience(PURPOSE).setIssuedAt().setExpirationTime(SESSION_MAX_AGE + "s").encrypt(key);
  if (value.length > 3800) throw Error("Browser account storage full");
  return value;
}

export async function openAccounts(value?: string): Promise<string[]> {
  if (!value || value.length > 3800) return [];
  const key = await authKey(PURPOSE);
  if (!key) return [];
  try {
    const { payload: { ids } } = await jwtDecrypt(value, key, {
      audience: PURPOSE, keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"],
      requiredClaims: ["iat", "exp"], maxTokenAge: SESSION_MAX_AGE,
    });
    return Array.isArray(ids) && ids.every(id => typeof id === "string" && /^[\w-]{43}$/.test(id)) ? [...new Set<string>(ids)] : [];
  } catch { return []; }
}

async function inventory(store: Store) {
  const active = store.get(SESSION_COOKIE)?.value;
  const saved = store.get(SAVED)?.value;
  const marker = store.get(MARKER)?.value ?? "";
  const [current, ids] = await Promise.all([verifySessionEnvelope(active), openAccounts(saved)]);
  return {
    marker, current, ids: ids.filter(id => id !== current?.sessionId),
    revision: hash(JSON.stringify(["browser-revision", active, saved, marker])),
  };
}

export async function browserRevision() {
  const { revision } = await inventory(await cookies());
  return revision;
}

export async function challengeRevision() {
  const token = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  return hash(JSON.stringify(["challenge-view", await browserRevision(), token]));
}

// Batch menu lookups. Recheck the complete database session on use.
async function eligible(ids: string[]) {
  if (!ids.length) return [];
  const rows = await db.authSession.findMany({
    where: { tokenHash: { in: ids.map(hash) }, expiresAt: { gt: new Date() },
      ...(requiresMfa() ? { mfaVerifiedAt: { not: null } } : {}),
      OR: [{ method: "password", account: { passwordHash: { not: "" } } },
           { method: "google", account: { googleSubject: { not: "" } } }] },
    select: { tokenHash: true, accountId: true, workspaceId: true, accountVersion: true, expiresAt: true,
      account: { select: { firstName: true, lastName: true, displayName: true, email: true,
        emailVerifiedAt: true, sessionVersion: true,
        memberships: { where: { role: "owner", suspendedAt: null }, select: { workspaceId: true } } } } },
  });
  const byHash = new Map(rows.map(row => [row.tokenHash, row]));
  return ids.flatMap(id => {
    const row = byHash.get(hash(id));
    if (!row || row.accountVersion !== row.account.sessionVersion ||
      (row.accountId === OWNER_ID) !== (row.workspaceId === OWNER_ID) ||
      needsEmailVerification({ emailVerified: !!row.account.emailVerifiedAt }) ||
      !row.account.memberships.some(m => m.workspaceId === row.workspaceId)) return [];
    return [{ id, ...row }];
  });
}

type Snapshot = Awaited<ReturnType<typeof inventory>>;
export const browserAccounts = cache(async function browserAccounts(session: AuthSession | null) {
  const { ids, revision, marker } = await inventory(await cookies());
  const others = await eligible(ids);
  return {
    revision, marker,
    current: session ? { email: session.email, ...profileNames(session) } : null,
    others: others.filter(row => row.accountId !== session?.accountId).map(({ id, account }) =>
      ({ ref: ref(id), email: account.email, ...profileNames(account) })),
  };
});
export type BrowserAccounts = Awaited<ReturnType<typeof browserAccounts>>;

function writeSaved(store: Store, value: string | null) {
  if (value) store.set(SAVED, value, options);
  else store.delete(SAVED);
}

function changeActive(store: Store, token: string | null, maxAge = SESSION_MAX_AGE) {
  store.delete("etsy_session");
  store.delete(CHALLENGE_COOKIE);
  store.set(GOOGLE_FLOW_COOKIE, "", { ...options, path: GOOGLE_FLOW_PATH, maxAge: 0 });
  store.delete(SHOP_VIEW_COOKIE);
  if (token) store.set(SESSION_COOKIE, token, { ...options, maxAge });
  else store.delete(SESSION_COOKIE);
  // This random marker only wakes other tabs. It is never accepted as proof.
  store.set(MARKER, randomUUID(), { ...options, httpOnly: false });
}

function candidates({current,ids}: Snapshot) {
  return eligible(current ? [current.sessionId, ...ids] : ids);
}

async function activate(store: Store, snapshot: Snapshot, token: string, session: AuthSession,
  available: Awaited<ReturnType<typeof eligible>>, expiresAt?: Date) {
  const { accountId, tokenHash } = session;
  const { current } = snapshot;
  const previous = current && current.accountId !== accountId ? current.sessionId : undefined;
  const keep = available.filter(row => row.accountId !== accountId).map(row => row.id);
  const sealed = keep.length ? await sealAccounts(keep) : null;
  const duplicates = available.filter(row => row.accountId === accountId && row.tokenHash !== tokenHash).map(row => row.tokenHash);
  const remaining = expiresAt ? Math.ceil((expiresAt.getTime() - Date.now()) / 1000) : SESSION_MAX_AGE;
  if (remaining <= 0) throw Error("Session ended");
  if (duplicates.length) await db.authSession.deleteMany({ where: { tokenHash: { in: duplicates }, accountId } });
  if (previous) await db.authSession.updateMany({ where: { tokenHash: hash(previous) }, data: { activeShopId: null } });
  writeSaved(store, sealed);
  changeActive(store, token, remaining);
  return restoreShopSelection(session).catch(() => false);
}

export async function addBrowserSession(token: string) {
  const store = await cookies();
  const snapshot = await inventory(store);
  const [session, available] = await Promise.all([verifyRequestSession(token), candidates(snapshot)]);
  if (!session) throw Error("Session unavailable");
  return activate(store, snapshot, token, session, available);
}

async function signOut(store: Store, snapshot: Snapshot, all: boolean) {
  const ids = all ? [...snapshot.ids] : [];
  if (snapshot.current) ids.push(snapshot.current.sessionId);
  if (ids.length) await db.authSession.deleteMany({ where: { tokenHash: { in: ids.map(hash) } } });
  if (all) store.delete(SAVED);
  changeActive(store, null);
}

export async function signOutCurrent() {
  const store = await cookies();
  await signOut(store, await inventory(store), false);
}

export async function changeBrowserAccount(revision: string, action: string, target: string) {
  const store = await cookies();
  const snapshot = await inventory(store);
  if (snapshot.revision !== revision) return null;
  if (action === "all" || action === "logout") {
    await signOut(store, snapshot, action === "all");
    return "/login";
  }
  const id = snapshot.ids.find(id => ref(id) === target);
  if (!id) return null;
  if (action === "remove") {
    const keep = snapshot.ids.filter(other => other !== id);
    const sealed = keep.length ? await sealAccounts(keep) : null;
    await db.authSession.deleteMany({ where: { tokenHash: hash(id) } });
    writeSaved(store, sealed);
    return snapshot.current ? "/account/browser" : "/login";
  }
  if (action !== "switch") return null;
  const available = await candidates(snapshot);
  const row = available.find(candidate => candidate.id === id);
  if (!row) return null;
  // Reuse the very same sign-in, MFA and hard deadline. No new session row.
  const token = await signSessionToken(id, row.accountId, row.workspaceId, row.expiresAt);
  if (!token) return null;
  const session = await verifyRequestSession(token);
  if (!session || needsEmailVerification(session)) return null;
  const restored = await activate(store, snapshot, token, session, available, row.expiresAt);
  return restored || session.legacyAccess ? "/" : "/workspace";
}

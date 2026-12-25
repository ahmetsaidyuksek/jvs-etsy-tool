import "server-only";
import { signInDetails } from "./auth/sign-in-details";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, SESSION_MAX_AGE } from "@/lib/session-token";
import { issueSession, revokeSession, verifyRequestSession, type AuthMethod, type AccountProof } from "@/lib/auth/store";
import { requiresMfa, needsEmailVerification } from "@/lib/auth/email-policy";
import { beginChallenge, CHALLENGE_COOKIE, CHALLENGE_SECONDS } from "@/lib/auth/mfa";
import { OWNER_WORKSPACE_ID } from "@/lib/workspace";
import { SHOP_VIEW_COOKIE,restoreShopSelection } from "@/lib/etsy/shop-view";

export const sessionCookieOptions = () => ({
  httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_MAX_AGE,
});

export async function startSignIn(account: AccountProof, method: AuthMethod, destination: unknown) {
  const path = safeNextPath(destination);
  const next = path === "/invitation" || account.workspaceId === OWNER_WORKSPACE_ID ? path : "/workspace";
  if (!requiresMfa()) {
    const restored=await createSession(account, method);
    return restored && next==="/workspace" ? "/" : next;
  }
  const token = await beginChallenge(account, method, next);
  await deleteSession();
  (await cookies()).set(CHALLENGE_COOKIE, token, { ...sessionCookieOptions(), maxAge: CHALLENGE_SECONDS });
  return "/authenticate";
}

export async function createSession(account: AccountProof, method: AuthMethod, verifiedAt?: Date): Promise<boolean> {
  const token = await issueSession(account, method, verifiedAt, signInDetails(await headers()));
  if (!token) throw new Error("Authentication is not configured");
  const store = await cookies();
  await revokeSession(store.get(SESSION_COOKIE)?.value);
  store.delete("etsy_session");
  store.delete(SHOP_VIEW_COOKIE);
  store.delete(CHALLENGE_COOKIE);
  store.set(SESSION_COOKIE, token, sessionCookieOptions());
  return restoreShopSelection(token,{accountId:account.id,workspaceId:account.workspaceId}).catch(()=>false);
}

export async function deleteSession(): Promise<void> {
  const store = await cookies();
  await revokeSession(store.get(SESSION_COOKIE)?.value);
  store.delete(CHALLENGE_COOKIE);
  store.delete(SESSION_COOKIE);
  store.delete("etsy_session");
  store.delete(SHOP_VIEW_COOKIE);
}

export const getSession = cache(async () => {
  const store = await cookies();
  return verifyRequestSession(store.get(SESSION_COOKIE)?.value);
});

export async function requireAccountSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (needsEmailVerification(session)) redirect("/verify-email");
  return session;
}

import { getBusinessScope } from "./business-scope";

/** Revalidate the account, membership and current workspace before shared access. */
export async function requireOwnerWorkspaceSession() {
  const { session } = await getBusinessScope();
  if (!session) redirect("/login");
  return session;
}

export async function requireSession() {
  const { session, shop } = await getBusinessScope();
  if (!session) redirect("/login");
  if (!shop) redirect("/shops?unavailable=1");
  return session;
}

export async function requestIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-vercel-forwarded-for") ?? (process.env.NODE_ENV !== "production" ? h.get("x-forwarded-for") : null) ?? "unknown").split(",")[0].trim();
}

export function safeNextPath(next: unknown): string {
  if (typeof next === "string" && next.length <= 1500 && next.startsWith("/") && !next.startsWith("//") &&
    !/[\\\u0000-\u001f\u007f]/.test(next) && !/^\/login(?:[/?#]|$)/.test(next) && !/^\/api\//.test(next)) {
    try {
      const decoded = decodeURIComponent(next);
      if (!decoded.startsWith("//") && !/[\\\u0000-\u001f\u007f]/.test(decoded) && new URL(next, "https://local.invalid").origin === "https://local.invalid") return next;
    } catch { /* malformed escaped URL */ }
  }
  return "/";
}

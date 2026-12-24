import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, SESSION_MAX_AGE } from "@/lib/session-token";
import { issueSession, revokeSession, verifyDatabaseSession, type AuthMethod, type AccountProof } from "@/lib/auth/store";
import { needsEmailVerification } from "@/lib/auth/email-policy";
import { currentShopState, SHOP_VIEW_COOKIE } from "@/lib/etsy/shop-view";

export const sessionCookieOptions = () => ({
  httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_MAX_AGE,
});

export async function createSession(account: AccountProof, method: AuthMethod): Promise<void> {
  const token = await issueSession(account, method);
  if (!token) throw new Error("Authentication is not configured");
  const store = await cookies();
  await revokeSession(store.get(SESSION_COOKIE)?.value);
  store.delete("etsy_session");
  store.delete(SHOP_VIEW_COOKIE);
  store.set(SESSION_COOKIE, token, sessionCookieOptions());
}

export async function deleteSession(): Promise<void> {
  const store = await cookies();
  await revokeSession(store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
  store.delete("etsy_session");
  store.delete(SHOP_VIEW_COOKIE);
}

export const getSession = cache(async () => {
  const store = await cookies();
  return verifyDatabaseSession(store.get(SESSION_COOKIE)?.value);
});

export async function requireAccountSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (needsEmailVerification(session)) redirect("/verify-email");
  return session;
}

/** Shared legacy workspace resources (not shop-specific mutations). */
export async function requireOwnerWorkspaceSession() {
  const session=await requireAccountSession();
  if(!session.legacyAccess) redirect("/workspace");
  return session;
}

/* All existing business data is unscoped, so fail closed for every new workspace. */
export async function requireSession() {
  const session = await requireAccountSession();
  if (!session.legacyAccess) redirect("/workspace");
  if (!(await currentShopState(session)).view.legacyBusiness) redirect("/shops?unavailable=1");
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

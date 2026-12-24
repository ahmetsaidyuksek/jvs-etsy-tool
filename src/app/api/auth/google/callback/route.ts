import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-token";
import { safeNextPath, sessionCookieOptions } from "@/lib/auth";
import { authenticateGoogle, canLinkGoogle, issueSession, linkGoogle, revokeSession, verifyDatabaseSession } from "@/lib/auth/store";
import { exchangeGoogleCode, getGoogleAuthConfig, GOOGLE_FLOW_COOKIE, GOOGLE_FLOW_PATH, readGoogleFlow } from "@/lib/auth/google";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const flow = await readGoogleFlow(request.cookies.get(GOOGLE_FLOW_COOKIE)?.value, request.nextUrl.searchParams.get("state"));
  function respond(path: string) {
    const response = NextResponse.redirect(new URL(path, origin));
    response.cookies.set(GOOGLE_FLOW_COOKIE, "", { path: GOOGLE_FLOW_PATH, maxAge: 0, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
  const fail = (reason: string) => respond((flow?.mode === "link" ? "/settings/account" : "/login") + "?google=" + reason);
  const config = getGoogleAuthConfig();
  if (!flow || !config || new URL(config.redirectUri).origin !== origin || request.nextUrl.searchParams.has("error")) return fail("failed");
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return fail("failed");
  try {
    const existingCookie = request.cookies.get(SESSION_COOKIE)?.value;
    // Explicit linking requires the same recent password-authenticated session as start.
    const session = flow.mode === "link" ? await verifyDatabaseSession(existingCookie) : null;
    if (flow.mode === "link" && (!session || !canLinkGoogle(session) || session.tokenHash !== flow.sessionHash || session.googleLinked)) return fail("reauth");
    const identity = await exchangeGoogleCode(config, flow, code);
    if (flow.mode === "link") {
      if (!session || !await linkGoogle(session, identity.subject, identity.email)) return fail("failed");
      return respond("/settings/account?google=linked");
    }
    const account = await authenticateGoogle(identity.subject, identity.email);
    if (!account) return fail("not-linked");
    const token = await issueSession(account, "google");
    if (!token) return fail("failed");
    await revokeSession(existingCookie);
    const response = respond(account.workspaceId === "owner" ? safeNextPath(flow.next) : "/workspace");
    response.cookies.delete("etsy_session");
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return response;
  } catch { return fail("failed"); }
}

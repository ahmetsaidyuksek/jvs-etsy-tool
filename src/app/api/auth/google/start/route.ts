import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-token";
import { safeNextPath } from "@/lib/auth";
import { canLinkGoogle, verifyDatabaseSession } from "@/lib/auth/store";
import { beginGoogleFlow, getGoogleAuthConfig, GOOGLE_FLOW_COOKIE, GOOGLE_FLOW_PATH } from "@/lib/auth/google";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const mode = request.nextUrl.searchParams.get("mode") === "link" ? "link" : "login";
  const fail = (reason: string) => NextResponse.redirect(new URL(mode === "link" ? "/settings/account?google=" + reason : "/login?google=" + reason, origin));
  const config = getGoogleAuthConfig();
  if (!config || new URL(config.redirectUri).origin !== origin) return fail("config");
  let hash: string | null = null;
  if (mode === "link") {
    const session = await verifyDatabaseSession(request.cookies.get(SESSION_COOKIE)?.value);
    if (!session || !canLinkGoogle(session) || session.googleLinked) return fail("reauth");
    hash = session.tokenHash;
  }
  try {
    const next = mode === "link" ? "/settings/account" : safeNextPath(request.nextUrl.searchParams.get("next"));
    const { url, encrypted } = await beginGoogleFlow(config, mode, next, hash);
    const response = NextResponse.redirect(url);
    response.cookies.set(GOOGLE_FLOW_COOKIE, encrypted, {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: GOOGLE_FLOW_PATH, maxAge: 600,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch { return fail("failed"); }
}

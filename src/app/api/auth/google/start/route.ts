import { NextRequest, NextResponse } from "next/server";
import { safeNextPath } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session-token";
import { beginGoogleFlow, getGoogleAuthConfig, GOOGLE_FLOW_COOKIE, GOOGLE_FLOW_PATH } from "@/lib/auth/google";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  if(request.nextUrl.searchParams.get("mode")==="link")return NextResponse.redirect(new URL("/account",origin));
  const fail = (reason: string) => NextResponse.redirect(new URL("/login?google=" + reason + (request.cookies.has(SESSION_COOKIE) ? "&add=1" : ""), origin));
  const config = getGoogleAuthConfig();
  if (!config || new URL(config.redirectUri).origin !== origin) return fail("config");
  try {
    const next = safeNextPath(request.nextUrl.searchParams.get("next"));
    const { url, encrypted } = await beginGoogleFlow(config, "login", next, null);
    const response = NextResponse.redirect(url);
    response.cookies.set(GOOGLE_FLOW_COOKIE, encrypted, {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: GOOGLE_FLOW_PATH, maxAge: 600,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch { return fail("failed"); }
}

import { NextRequest, NextResponse } from "next/server";
import { startSignIn } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session-token";
import { authenticateGoogle } from "@/lib/auth/store";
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
  const fail = (reason: string) => respond("/login?google=" + reason + (request.cookies.has(SESSION_COOKIE) ? "&add=1" : "") + (flow?.next==="/invitation" ? "&next=/invitation" : ""));
  if(flow?.mode==="link")return respond("/account");
  const config = getGoogleAuthConfig();
  if (!flow || !config || new URL(config.redirectUri).origin !== origin || request.nextUrl.searchParams.has("error")) return fail("failed");
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return fail("failed");
  try {
    const identity = await exchangeGoogleCode(config, flow, code);
    const account = await authenticateGoogle(identity.subject, identity.email, request.cookies.get("team-invitation")?.value);
    if (!account) return fail("not-linked");
    return respond(await startSignIn(account, "google", flow.next));
  } catch { return fail("failed"); }
}

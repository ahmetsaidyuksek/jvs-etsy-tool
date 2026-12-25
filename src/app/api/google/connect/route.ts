import { NextResponse } from "next/server";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { createAuthRequest, getGoogleConfig } from "@/lib/drive/oauth";

const GOOGLE_OAUTH_COOKIE = "google_oauth";

export async function GET(request: Request) {
  const session=await requireOwnerWorkspaceSession();
  const origin = new URL(request.url).origin;

  const config = getGoogleConfig();
  if (!config) return NextResponse.redirect(new URL("/?drive=1&gerror=config#drive", origin));

  const { url, state, verifier } = createAuthRequest(config);
  const res = NextResponse.redirect(url);
  res.cookies.set(GOOGLE_OAUTH_COOKIE, JSON.stringify({ state, verifier,sessionHash:session.tokenHash,workspaceId:session.workspaceId }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/google",
    maxAge: 600,
  });
  return res;
}

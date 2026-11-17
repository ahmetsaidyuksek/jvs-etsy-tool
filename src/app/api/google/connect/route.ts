import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { createAuthRequest, getGoogleConfig } from "@/lib/drive/oauth";

const GOOGLE_OAUTH_COOKIE = "google_oauth";

export async function GET(request: Request) {
  await requireSession();
  const origin = new URL(request.url).origin;

  const config = getGoogleConfig();
  if (!config) return NextResponse.redirect(new URL("/settings?gerror=config", origin));

  const { url, state, verifier } = createAuthRequest(config);
  const res = NextResponse.redirect(url);
  res.cookies.set(GOOGLE_OAUTH_COOKIE, JSON.stringify({ state, verifier }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/google",
    maxAge: 600,
  });
  return res;
}

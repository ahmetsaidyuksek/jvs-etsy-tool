import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { ETSY_SCOPES } from "@/lib/etsy";

const OAUTH_COOKIE = "etsy_oauth";

export async function GET(request: Request) {
  await requireSession();
  const origin = new URL(request.url).origin;

  const redirectUri = process.env.ETSY_REDIRECT_URI;
  const clientId = process.env.ETSY_API_KEY;
  if (!redirectUri || !clientId) {
    return NextResponse.redirect(new URL("/settings?error=config", origin));
  }

  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  const url = new URL("https://www.etsy.com/oauth/connect");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  // URLSearchParams bosluklari "+" yapar; Etsy %20 bekler.
  const base = url.toString();
  const query = `&scope=${ETSY_SCOPES.join("%20")}&state=${state}&code_challenge=${challenge}&code_challenge_method=S256`;

  const res = NextResponse.redirect(base + query);
  res.cookies.set(OAUTH_COOKIE, JSON.stringify({ state, verifier }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/etsy",
    maxAge: 600,
  });
  return res;
}

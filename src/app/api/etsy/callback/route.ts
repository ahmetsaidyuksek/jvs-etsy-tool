import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { exchangeAuthorizationCode } from "@/lib/etsy/client";
import { createEphemeralClient, saveConnection, WorkspaceShopError } from "@/lib/etsy";

const COOKIE = "etsy_oauth";

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function GET(request: NextRequest) {
  await requireSession();
  const origin = request.nextUrl.origin;
  const fail = (code: string) => {
    const res = NextResponse.redirect(new URL(`/settings?error=${code}`, origin));
    res.cookies.delete({ name: COOKIE, path: "/api/etsy" });
    return res;
  };

  const params = request.nextUrl.searchParams;
  if (params.get("error")) return fail("denied");

  const code = params.get("code");
  const state = params.get("state");
  const raw = request.cookies.get(COOKIE)?.value;
  if (!code || !state || !raw) return fail("state");

  let saved: { state?: string; verifier?: string };
  try {
    saved = JSON.parse(raw);
  } catch {
    return fail("state");
  }
  if (!saved.state || !saved.verifier || !safeEqual(saved.state, state)) return fail("state");

  const redirectUri = process.env.ETSY_REDIRECT_URI;
  if (!redirectUri) return fail("config");

  try {
    const tokens = await exchangeAuthorizationCode({ code, codeVerifier: saved.verifier, redirectUri });
    const me = await createEphemeralClient(tokens, null).getMe();
    const shopId = me.shop_id ? String(me.shop_id) : null;
    let shopName: string | null = null;
    if (shopId) {
      const shop = await createEphemeralClient(tokens, shopId).getShop();
      shopName = shop.shop_name;
    }
    await saveConnection({ tokens, shopId, shopName, userId: String(me.user_id) });
  } catch (err) {
    if (err instanceof WorkspaceShopError) return fail(err.code);
    return fail("exchange");
  }

  await logActivity({ action: "settings.etsy_connect", entityType: "settings", label: "Connected Etsy shop" });
  const res = NextResponse.redirect(new URL("/settings?connected=1", origin));
  res.cookies.delete({ name: COOKIE, path: "/api/etsy" });
  return res;
}

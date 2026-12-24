import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-token";
import { verifyDatabaseSession } from "@/lib/auth/store";
import { canAccessBusiness, isolatedAccountPath } from "@/lib/auth/policy";
import { needsEmailVerification } from "@/lib/auth/email-policy";
import { readShopState, SHOP_VIEW_COOKIE } from "@/lib/etsy/shop-view";

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/login" || pathname === "/register" || pathname === "/verify-email" || pathname === "/forgot-password" || pathname === "/api/auth/google/start" || pathname === "/api/auth/google/callback" ||
      pathname === "/api/cron/purge-trash" || pathname === "/api/cron/backup") return NextResponse.next();
  let session = null;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token) { try { session = await verifyDatabaseSession(token); } catch { session = null; } }
  if (session) {
    if (needsEmailVerification(session)) {
      if (pathname.startsWith("/api/")) return NextResponse.json({error:"Email verification required"}, {status:403});
      return NextResponse.redirect(new URL("/verify-email",request.url));
    }
    if (isolatedAccountPath(pathname)) return NextResponse.next();
    if (canAccessBusiness(session)) {
      try {
        const { view } = await readShopState(session, request.cookies.get(SHOP_VIEW_COOKIE)?.value);
        if (view.legacyBusiness) return NextResponse.next();
      } catch { /* Fail closed; do not fall back to the primary shop. */ }
      if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Selected shop view does not support this operation yet" }, { status: 403 });
      return NextResponse.redirect(new URL("/shops?unavailable=1", request.url));
    }
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Workspace data unavailable" }, { status: 403 });
    return NextResponse.redirect(new URL("/workspace", request.url));
  }
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL("/login", request.url);
  url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}
export const config = {
  matcher: ["/((?!_next/|api/health$|favicon\\.ico$|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|txt|xml|webmanifest)$).*)"],
};

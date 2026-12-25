import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-token";
import { verifyRequestSession } from "@/lib/auth/store";
import {sharedRoutes} from "@/lib/team/navigation";
import { accessiblePath, isolatedAccountPath } from "@/lib/auth/policy";
import { needsEmailVerification } from "@/lib/auth/email-policy";
import { mutationScope, readShopState, SHOP_VIEW_COOKIE } from "@/lib/etsy/shop-view";

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // The account chooser is also available after signing out of just one account.
  // It validates the browser cookie, the rendered revision and the target session.
  if (pathname === "/api/account/browser") return NextResponse.next();
  if (pathname === "/authenticate" || pathname === "/invitation" || pathname === "/login" || pathname === "/register" || pathname === "/verify-email" || pathname === "/forgot-password" || pathname === "/api/auth/google/start" || pathname === "/api/auth/google/callback" ||
      pathname === "/api/cron/purge-trash" || pathname === "/api/cron/backup") return NextResponse.next();
  let session = null;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token) { try { session = await verifyRequestSession(token); } catch { session = null; } }
  if (session) {
    if (needsEmailVerification(session)) {
      if (pathname.startsWith("/api/")) return NextResponse.json({error:"Email verification required"}, {status:403});
      return NextResponse.redirect(new URL("/verify-email",request.url));
    }
    const mutation = !["GET", "HEAD", "OPTIONS"].includes(request.method);
    const account = isolatedAccountPath(pathname);

    // Next forwards custom POST headers to a redirect GET after a shop switch.
    // Action digests apply only to writes. Reads have a separate tab-bound digest.
    const readScope = request.headers.get("x-jvs-scope");
    const scope = mutation ? request.headers.get("x-jvs-action-scope") ?? readScope : readScope;
    const personal=account && !["/team","/team/online","/library"].includes(pathname);
    if (!mutation && !scope && personal) return NextResponse.next();
    try {
      const { view } = await readShopState(session, request.cookies.get(SHOP_VIEW_COOKIE)?.value);
      // Never redirect a stale POST with its request body to a different route.
      if ((scope || mutation) && scope !== mutationScope(session, view)) {
        return NextResponse.json({ error: "Shop selection changed" }, { status: 409, headers: { "x-jvs-stale": "1" } });
      }
      if(view.shared || view.lostShared){
        if(personal)return NextResponse.next();
        const grant=view.shared;
        if(grant && sharedRoutes(grant.keys,grant.isAdmin).includes(pathname))return NextResponse.next();
        if(mutation || pathname.startsWith("/api/"))return NextResponse.json({error:"Shop access denied"},{status:403});
        return NextResponse.redirect(new URL(grant?"/":"/shops?unavailable=1",request.url));
      }
      if (account || accessiblePath(pathname, view.selectedId, view.legacyBusiness)) return NextResponse.next();
    } catch { /* Reject unavailable scopes. */ }
    if (mutation || pathname.startsWith("/api/")) return NextResponse.json({ error: "Workspace data unavailable" }, { status: 403 });
    return NextResponse.redirect(new URL("/shops?unavailable=1", request.url));
  }
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL("/login", request.url);
  url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}
export const config = {
  matcher: ["/((?!_next/|api/health$|favicon\\.ico$|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|txt|xml|webmanifest)$).*)"],
};

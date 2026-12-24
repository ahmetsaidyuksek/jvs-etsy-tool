import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-token";
import { verifyDatabaseSession } from "@/lib/auth/store";

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Only these exact unauthenticated entry points are permitted.
  if (pathname === "/login" || pathname === "/api/auth/google/start" || pathname === "/api/auth/google/callback" ||
      pathname === "/api/cron/purge-trash" || pathname === "/api/cron/backup") return NextResponse.next();

  let authed = false;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token) {
    // Fail closed for revoked/expired sessions, including direct data requests.
    try { authed = !!await verifyDatabaseSession(token); } catch { authed = false; }
  }
  if (authed) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL("/login", request.url);
  url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/|api/health$|favicon\\.ico$|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|txt|xml|webmanifest)$).*)"],
};

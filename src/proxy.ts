import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session-token";

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // /admin kendi sifresi ve cerezi (admin_session) ile korunur; ana oturumdan bagimsizdir.
  // Her admin sayfasi/aksiyonu cerezi kendisi dogrular (src/lib/admin/guard.ts).
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return NextResponse.next();
  }
  // Vercel Cron: oturum cerezi yoktur; rota CRON_SECRET (Authorization: Bearer) ile kendini korur.
  if (pathname === "/api/cron/purge-trash" || pathname === "/api/cron/backup") {
    return NextResponse.next();
  }
  const authed = await verifySessionToken(
    request.cookies.get(SESSION_COOKIE)?.value,
  );

  if (pathname === "/login") {
    if (authed) return NextResponse.redirect(new URL("/", request.url));
    return NextResponse.next();
  }

  if (authed) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL("/login", request.url);
  url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    // _next, /api/health, favicon ve statik dosya uzantilari haric hepsi
    "/((?!_next/|api/health$|favicon\\.ico$|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|txt|xml|webmanifest)$).*)",
  ],
};

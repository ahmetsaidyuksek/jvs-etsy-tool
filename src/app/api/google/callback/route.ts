import { after } from "next/server";
import { initializeTree } from "@/lib/drive/tree";
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { logActivity } from "@/lib/activity/log";
import { withAccountDrive } from "@/lib/business-scope";
import { saveGoogleConnection, driveLinked } from "@/lib/drive/connection";
import { ensureRootFolder } from "@/lib/drive/client";
import {
  DRIVE_FILE_SCOPE,
  emailFromIdToken,
  exchangeAuthorizationCode,
  fetchEmail,
  getGoogleConfig,
} from "@/lib/drive/oauth";

const COOKIE = "google_oauth";

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function GET(request: NextRequest) {
  return withAccountDrive(async session => {
    const origin = request.nextUrl.origin;
    const linked = await driveLinked();
    const done = (query: string) => {
      const res = NextResponse.redirect(new URL(`/account?drive=1&${query}#drive`, origin));
      res.cookies.delete({ name: COOKIE, path: "/api/google" });
      return res;
    };
    const fail = (code: string) => done(`gerror=${code}`);

    const params = request.nextUrl.searchParams;
    if (params.get("error")) return fail("denied");

    const code = params.get("code");
    const state = params.get("state");
    const raw = request.cookies.get(COOKIE)?.value;
    if (!code || !state || !raw) return fail("state");

    let saved: { state?: string; verifier?: string; sessionHash?:string;workspaceId?:string };
    try {
      saved = JSON.parse(raw);
    } catch {
      return fail("state");
    }
    if (!saved.state || !saved.verifier || saved.sessionHash!==session.tokenHash || saved.workspaceId!==session.workspaceId || !safeEqual(saved.state, state)) return fail("state");

    const config = getGoogleConfig();
    if (!config) return fail("config");

    try {
      const tokens = await exchangeAuthorizationCode(config, code, saved.verifier);
      if (!tokens.access_token) return fail("exchange");
      if (!tokens.refresh_token) return fail("norefresh");
      const scopes = tokens.scope ?? "";
      if (!scopes.split(" ").includes(DRIVE_FILE_SCOPE)) return fail("scope");
      const email = emailFromIdToken(tokens.id_token) ?? (await fetchEmail(tokens.access_token));
      await saveGoogleConnection({
        email,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresInSec: tokens.expires_in ?? 3600,
        scopes,
      });
    } catch {
      return fail("exchange");
    }

    try {
      const root=await ensureRootFolder();
      if(!linked||root.created)after(()=>initializeTree().catch(()=>console.warn("Drive setup incomplete. Check folders in Account.")));
    } catch {
      return fail("folder");
    }
    await logActivity({ action: "settings.google_connect", entityType: "settings", label: "Connected Google Drive" });
    return done("gconnected=1");
  });
}

import "server-only";
import { createHash, randomBytes } from "node:crypto";

// Google OAuth 2.0 (kullanıcı hesabı). "drive.file" (uygulamanın kendi dosyaları) + "drive" (uygulama içi Drive gezgininde
// tüm Drive'ı görmek ve seçilen dosyaları içe aktarırken taşıyabilmek için) + hesabı göstermek için "openid email".
// Uygulama yalnızca kullanıcının seçtiği dosyalara ve kendi oluşturduklarına dokunur.
export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const DRIVE_FULL_SCOPE = "https://www.googleapis.com/auth/drive";
export const GOOGLE_SCOPES = ["openid", "email", DRIVE_FILE_SCOPE, DRIVE_FULL_SCOPE] as const;

/** Baglantida tum Drive izni var mi (eski baglantilar yalnizca drive.file). */
export const hasFullDrive = (scopes: string | null | undefined): boolean => (scopes ?? "").split(" ").includes(DRIVE_FULL_SCOPE);

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

export type GoogleConfig = { clientId: string; clientSecret: string; redirectUri: string };

export function getGoogleConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (!clientId || !clientSecret || !redirectUri) return null;
  return { clientId, clientSecret, redirectUri };
}

/** Yetkilendirme adresi + durum/PKCE değerleri (çerezde saklanır). */
export function createAuthRequest(config: GoogleConfig): { url: string; state: string; verifier: string } {
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return { url: url.toString(), state, verifier };
}

export type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
};

export class OAuthError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
  ) {
    super(`Google OAuth hatası: ${code}`);
    this.name = "OAuthError";
  }
}

async function postToken(body: Record<string, string>): Promise<TokenResponse> {
  let res: Response;
  try {
    res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body),
      cache: "no-store",
    });
  } catch {
    throw new OAuthError("network", 0);
  }
  const json = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok) throw new OAuthError(json.error ?? `http_${res.status}`, res.status);
  return json;
}

export function exchangeAuthorizationCode(config: GoogleConfig, code: string, codeVerifier: string) {
  return postToken({
    code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    grant_type: "authorization_code",
    code_verifier: codeVerifier,
  });
}

export function refreshAccessToken(config: GoogleConfig, refreshToken: string) {
  return postToken({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
}

/** Jetonu Google tarafında iptal eder (en iyi çaba; hata verirse yok sayılır). */
export async function revokeToken(token: string): Promise<boolean> {
  try {
    const res = await fetch(REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
      cache: "no-store",
    });
    await res.body?.cancel().catch(() => undefined);
    return res.ok;
  } catch {
    return false;
  }
}

/** id_token yükünden e-posta. Jeton doğrudan Google'ın token ucundan TLS ile geldiği için imza doğrulanmaz. */
export function emailFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as {
      email?: unknown;
    };
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
}

export async function fetchEmail(accessToken: string): Promise<string | null> {
  try {
    const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { email?: unknown };
    return typeof j.email === "string" ? j.email : null;
  } catch {
    return null;
  }
}

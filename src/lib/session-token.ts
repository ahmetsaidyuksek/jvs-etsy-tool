// Edge-safe: proxy.ts also uses this module.
import { SignJWT, jwtVerify } from "jose";
import { OWNER_PRINCIPAL, type OwnerPrincipal } from "./workspace";

export const SESSION_COOKIE = "etsy_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;
const ISSUER = "jvs-etsy-tool";
const AUDIENCE = "jvs-dashboard";

export function getSessionSecret(): Uint8Array<ArrayBuffer> | null {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) return null;
  return new TextEncoder().encode(secret);
}

export function isAuthConfigured(): boolean {
  return Boolean(process.env.APP_PASSWORD) && getSessionSecret() !== null;
}

// Domain-separated HMAC key bound to the application password, not the OAuth
// encryption key. Rotating APP_PASSWORD revokes existing sessions without
// affecting encrypted Etsy/Drive tokens or admin sessions.
async function sessionKey(): Promise<Uint8Array | null> {
  const key = getSessionSecret();
  const password = process.env.APP_PASSWORD;
  if (!key || !password) return null;
  const hmac = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derived = await crypto.subtle.sign("HMAC", hmac, new TextEncoder().encode(`jvs-dashboard-session-v2:${password}`));
  return new Uint8Array(derived);
}

export async function signSessionToken(): Promise<string | null> {
  const key = await sessionKey();
  if (!key) return null;
  return new SignJWT({ ...OWNER_PRINCIPAL })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(key);
}

export async function verifySessionPrincipal(token: string | undefined | null): Promise<OwnerPrincipal | null> {
  if (!token) return null;
  const key = await sessionKey();
  if (!key) return null;
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"], issuer: ISSUER, audience: AUDIENCE,
      requiredClaims: ["sub", "iat", "exp", "workspaceId", "role"],
      maxTokenAge: SESSION_MAX_AGE,
    });
    if (payload.sub !== OWNER_PRINCIPAL.sub || payload.workspaceId !== OWNER_PRINCIPAL.workspaceId || payload.role !== OWNER_PRINCIPAL.role) return null;
    return OWNER_PRINCIPAL;
  } catch {
    return null;
  }
}

export async function verifySessionToken(token: string | undefined | null): Promise<boolean> {
  return (await verifySessionPrincipal(token)) !== null;
}

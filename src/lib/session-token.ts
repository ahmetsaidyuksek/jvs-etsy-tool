// Lightweight signed envelope; a database session is required for authorization.
import { SignJWT, jwtVerify } from "jose";
import { OWNER_PRINCIPAL } from "./workspace";

export const SESSION_COOKIE = "jvs_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;
const ISSUER = "jvs-etsy-tool";
const AUDIENCE = "jvs-dashboard-v3";

export function getSessionSecret(): Uint8Array<ArrayBuffer> | null {
  const secret = process.env.SESSION_SECRET;
  return secret && secret.length >= 32 ? new TextEncoder().encode(secret) : null;
}

export function isAuthConfigured(): boolean {
  return getSessionSecret() !== null;
}

/** Different keys for dashboard sessions, OAuth state, and token encryption. */
export async function authKey(purpose: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const secret = getSessionSecret();
  if (!secret) return null;
  const material = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: new TextEncoder().encode("jvs-auth-v3:" + purpose) }, material, 256);
  return new Uint8Array(bits);
}

const validId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);

export async function signSessionToken(sessionId: string): Promise<string | null> {
  const key = await authKey("session");
  if (!key || !validId(sessionId)) return null;
  return new SignJWT({ ...OWNER_PRINCIPAL })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER).setAudience(AUDIENCE).setJti(sessionId)
    .setIssuedAt().setExpirationTime(`${SESSION_MAX_AGE}s`).sign(key);
}

export async function verifySessionEnvelope(token: string | undefined | null): Promise<{ sessionId: string } | null> {
  if (!token || token.length > 2000) return null;
  const key = await authKey("session");
  if (!key) return null;
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"], issuer: ISSUER, audience: AUDIENCE,
      requiredClaims: ["sub", "iat", "exp", "jti", "workspaceId", "role"], maxTokenAge: SESSION_MAX_AGE,
    });
    if (payload.sub !== OWNER_PRINCIPAL.sub || payload.workspaceId !== OWNER_PRINCIPAL.workspaceId ||
        payload.role !== OWNER_PRINCIPAL.role || !validId(payload.jti)) return null;
    return { sessionId: payload.jti };
  } catch {
    return null;
  }
}

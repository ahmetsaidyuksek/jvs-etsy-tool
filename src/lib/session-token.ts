// Signed envelope only; account, workspace membership, and database session
// must all be validated before an authenticated request is authorized.
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "jvs_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;
const ISSUER = "jvs-etsy-tool";
const AUDIENCE = "jvs-dashboard-v4";

export function getSessionSecret(): Uint8Array<ArrayBuffer> | null {
  const secret = process.env.SESSION_SECRET;
  return secret && secret.length >= 32 ? new TextEncoder().encode(secret) : null;
}
export function isAuthConfigured(): boolean { return getSessionSecret() !== null; }

/** Do not change this derivation or the existing Etsy/Drive encryption secret. */
export async function authKey(purpose: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const secret = getSessionSecret();
  if (!secret) return null;
  const material = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: new TextEncoder().encode("jvs-auth-v3:" + purpose) }, material, 256);
  return new Uint8Array(bits);
}
const validId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
const validPrincipal = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);

export type Envelope = { sessionId: string; accountId: string; workspaceId: string };

export async function signSessionToken(sessionId: string, accountId: string, workspaceId: string, deadline?: Date): Promise<string | null> {
  const key = await authKey("session-v4");
  if (!key || !validId(sessionId) || !validPrincipal(accountId) || !validPrincipal(workspaceId)) return null;
  return new SignJWT({ sub: accountId, workspaceId, role: "owner" })
    .setProtectedHeader({ alg: "HS256" }).setIssuer(ISSUER).setAudience(AUDIENCE).setJti(sessionId)
    .setIssuedAt().setExpirationTime(deadline ? Math.floor(deadline.getTime() / 1000) : `${SESSION_MAX_AGE}s`).sign(key);
}

export async function verifySessionEnvelope(token: string | undefined | null): Promise<Envelope | null> {
  if (!token || token.length > 2000) return null;
  const key = await authKey("session-v4");
  if (!key) return null;
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"], issuer: ISSUER, audience: AUDIENCE,
      requiredClaims: ["sub","iat","exp","jti","workspaceId","role"], maxTokenAge: SESSION_MAX_AGE,
    });
    if (payload.role !== "owner" || !validPrincipal(payload.sub) || !validPrincipal(payload.workspaceId) || !validId(payload.jti)) return null;
    return { sessionId: payload.jti, accountId: payload.sub, workspaceId: payload.workspaceId };
  } catch { return null; }
}

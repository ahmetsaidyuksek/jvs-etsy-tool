// Edge-safe: proxy.ts tarafindan da kullanilir. node-only / server-only import yok.
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "etsy_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 gun (saniye)

/** SESSION_SECRET en az 32 karakter degilse yok sayilir (fail closed). */
export function getSessionSecret(): Uint8Array | null {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) return null;
  return new TextEncoder().encode(secret);
}

export function isAuthConfigured(): boolean {
  return Boolean(process.env.APP_PASSWORD) && getSessionSecret() !== null;
}

export async function signSessionToken(): Promise<string | null> {
  const key = getSessionSecret();
  if (!key) return null;
  return new SignJWT({ sub: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(key);
}

export async function verifySessionToken(
  token: string | undefined | null,
): Promise<boolean> {
  if (!token) return false;
  const key = getSessionSecret();
  if (!key) return false;
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    return payload.sub === "owner";
  } catch {
    return false;
  }
}

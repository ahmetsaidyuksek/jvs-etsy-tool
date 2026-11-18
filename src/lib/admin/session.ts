// Admin paneli oturumu: ana uygulama oturumundan (jose JWT, "etsy_session") tamamen bagimsiz.
// Saf fonksiyonlar (node:crypto) — cookie okuma/yazma guard.ts'te.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "admin_session";
export const ADMIN_MAX_AGE = 60 * 60 * 8; // 8 saat (saniye)
export const ADMIN_MIN_PASSWORD_LENGTH = 12;
const TOKEN_PREFIX = "admin.v1";

/** ADMIN_PASSWORD en az 12 karakter ve SESSION_SECRET en az 32 karakter degilse admin kapali (fail closed). */
export function isAdminConfigured(
  adminPassword: string | undefined = process.env.ADMIN_PASSWORD,
  sessionSecret: string | undefined = process.env.SESSION_SECRET,
): boolean {
  return (
    typeof adminPassword === "string" &&
    adminPassword.length >= ADMIN_MIN_PASSWORD_LENGTH &&
    typeof sessionSecret === "string" &&
    sessionSecret.length >= 32
  );
}

/** Sabit zamanli sifre karsilastirmasi (iki taraf da SHA-256'lanir). */
export function checkAdminPassword(
  input: string,
  adminPassword: string | undefined = process.env.ADMIN_PASSWORD,
  sessionSecret: string | undefined = process.env.SESSION_SECRET,
): boolean {
  if (!isAdminConfigured(adminPassword, sessionSecret) || !adminPassword) {
    return false;
  }
  const a = createHash("sha256").update(input).digest();
  const b = createHash("sha256").update(adminPassword).digest();
  return timingSafeEqual(a, b);
}

// Anahtar hem SESSION_SECRET'a hem ADMIN_PASSWORD'e baglidir ve ayri bir amac etiketi tasir:
// ana oturum belirteci asla gecerli admin belirteci olamaz; ADMIN_PASSWORD degisince oturumlar duser.
function signingKey(adminPassword: string, sessionSecret: string): Buffer {
  return createHmac("sha256", sessionSecret)
    .update(`admin-session-key:${adminPassword}`)
    .digest();
}

function sign(exp: number, key: Buffer): string {
  return createHmac("sha256", key)
    .update(`${TOKEN_PREFIX}:${exp}`)
    .digest("base64url");
}

export function signAdminToken(
  nowMs: number = Date.now(),
  adminPassword: string | undefined = process.env.ADMIN_PASSWORD,
  sessionSecret: string | undefined = process.env.SESSION_SECRET,
): string | null {
  if (!isAdminConfigured(adminPassword, sessionSecret)) return null;
  const key = signingKey(adminPassword!, sessionSecret!);
  const exp = Math.floor(nowMs / 1000) + ADMIN_MAX_AGE;
  return `${TOKEN_PREFIX}.${exp}.${sign(exp, key)}`;
}

export function verifyAdminToken(
  token: string | undefined | null,
  nowMs: number = Date.now(),
  adminPassword: string | undefined = process.env.ADMIN_PASSWORD,
  sessionSecret: string | undefined = process.env.SESSION_SECRET,
): boolean {
  if (!token || !isAdminConfigured(adminPassword, sessionSecret)) return false;
  const parts = token.split(".");
  // "admin" "v1" exp sig
  if (parts.length !== 4 || `${parts[0]}.${parts[1]}` !== TOKEN_PREFIX) {
    return false;
  }
  const exp = Number(parts[2]);
  if (!Number.isInteger(exp) || exp * 1000 <= nowMs) return false;
  const key = signingKey(adminPassword!, sessionSecret!);
  const expected = Buffer.from(sign(exp, key));
  const given = Buffer.from(parts[3]);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

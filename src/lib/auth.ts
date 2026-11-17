import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  isAuthConfigured,
  signSessionToken,
  verifySessionToken,
} from "@/lib/session-token";

export { isAuthConfigured, verifySessionToken };

/** Sabit zamanli sifre karsilastirmasi (iki taraf da SHA-256'lanir). */
export function checkPassword(input: string): boolean {
  const expected = process.env.APP_PASSWORD;
  if (!expected || !isAuthConfigured()) return false;
  const a = createHash("sha256").update(input).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function createSession(): Promise<void> {
  const token = await signSessionToken();
  if (!token) throw new Error("SESSION_SECRET ayarlanmamis");
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export async function deleteSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export async function getSession(): Promise<{ sub: "owner" } | null> {
  const store = await cookies();
  const ok = await verifySessionToken(store.get(SESSION_COOKIE)?.value);
  return ok ? { sub: "owner" } : null;
}

/** Server action / route handler icin: oturum yoksa /login'e yonlendirir. */
export async function requireSession(): Promise<{ sub: "owner" }> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

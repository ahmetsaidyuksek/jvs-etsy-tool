import "server-only";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { normalizeEmail } from "./password";
import { authKey } from "@/lib/session-token";
import type { Locale } from "@/lib/i18n/config";

export type OtpPurpose = "register" | "verify" | "reset" | `recover:${string}` | `change:${string}`;
export const OTP_TTL_MS = 10 * 60_000;
const COOLDOWN_MS = 60_000;
const MAX_ATTEMPTS = 5;

// AuthRateLimit is an expiring, indexed auth-only store. Distinct prefixes keep
// OTP challenges and send quotas separate from IP login rate limits. No raw code
// or email is stored. This needs no changes to business tables or schema.
async function keyFor(purpose: OtpPurpose, email: string) {
  const key = await authKey("email-otp-v1");
  if (!key) throw new Error("Email verification unavailable");
  const hmac = (value: string) => createHmac("sha256", key).update(value).digest("hex");
  return { prefix: "otp:challenge:" + purpose + ":" + hmac("email:" + email) + ":", hmac };
}

export function emailOtpConfigured() {
  return !!process.env.RESEND_API_KEY && /^[a-z0-9](?:[a-z0-9.-]*\.[a-z]{2,})$/i.test(process.env.RESEND_EMAIL_DOMAIN?.trim() ?? "");
}
export async function deliverOtp(email: string, code: string, purpose: OtpPurpose, locale: Locale) {
  if (!emailOtpConfigured()) throw new Error("Email provider unavailable");
  const tr = locale === "tr";
  const subject = purpose === "reset" ? (tr ? "Şifre sıfırlama kodun" : "Your password reset code") : (tr ? "E-posta doğrulama kodun" : "Your email verification code");
  const message = tr ? "Bu kod 10 dakika geçerlidir. Bu işlemi sen başlatmadıysan mesajı yok say." : "This code expires in 10 minutes. If you did not request it, ignore this email.";
  const title = purpose.startsWith("recover:") ? (tr ? "Authenticator kurtarma kodun" : "Your authenticator recovery verification code") : subject;
  const html = '<div style="font-family:Arial,sans-serif;max-width:480px;margin:24px auto;padding:24px;border:1px solid #e5e7eb;border-radius:16px"><p style="color:#46576a;font-weight:bold">JavinSenseStudios</p><h2>' + title + '</h2><div style="font-size:32px;letter-spacing:8px;font-weight:bold">' + code + '</div><p style="color:#46576a">' + message + '</p></div>';
  return sendSecurityEmail(email, title, title + ": " + code + "\n\n" + message, html);
}

export async function notifyAuthenticatorChange(email: string, locale: Locale) {
  const tr = locale === "tr";
  const subject = tr ? "Authenticator değişikliği başlatıldı" : "Authenticator replacement started";
  const text = tr
    ? "Hesabında yeni bir Authenticator kurulumu başlatıldı. Tüm oturumları kapattık. Bunu sen yapmadıysan hemen şifreni değiştir ve hesabını kontrol et."
    : "Someone started replacing your authenticator. We signed out all devices. If this wasn’t you, reset your password immediately and review your account.";
  await sendSecurityEmail(email, subject, text);
}

export async function sendSecurityEmail(email: string, subject: string, text: string, html?: string) {
  if (!emailOtpConfigured()) throw new Error("Email provider unavailable");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "JavinSenseStudios <no-reply@" + process.env.RESEND_EMAIL_DOMAIN!.trim() + ">",
      to: [email], subject,
      text,
      html,
    }),
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Email delivery failed");
}

export type SendOtpResult = "sent" | "limited" | "unavailable";
export async function sendEmailCode(emailInput: unknown, purpose: OtpPurpose, locale: Locale,
  send = deliverOtp, now = new Date()): Promise<SendOtpResult> {
  const email = normalizeEmail(emailInput);
  if (!email) return "unavailable";
  const { prefix, hmac } = await keyFor(purpose, email);
  const nonce = randomBytes(16).toString("hex");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const challengeKey = prefix + nonce + ":" + hmac("code:" + prefix + nonce + ":" + code);
  const nextWindow = (ms: number) => new Date((Math.floor(now.getTime() / ms) + 1) * ms);
  const day = nextWindow(86400_000), hour = nextWindow(3600_000);
  // One transaction: throttle by recipient across purposes, reserve daily quota,
  // invalidate the older challenge, then create a new one.
  const reserved = await prisma.$transaction(async tx => {
    const cooldownKey = "otp:cooldown:" + hmac("recipient:" + email);
    const cooldown = await tx.authRateLimit.findUnique({ where: { key: cooldownKey } });
    if (cooldown && cooldown.expiresAt > now) return false;
    const hit = (key: string, expiresAt: Date) => tx.authRateLimit.upsert({where:{key},create:{key,expiresAt},update:{count:{increment:1}}});
    const perEmail = await hit("otp:hour:" + hour.getTime() + ":" + hmac("recipient:" + email), hour);
    if (perEmail.count > 3) return false;
    const daily = await hit("otp:day:" + day.getTime(), day);
    if (daily.count > 90) return false;
    await tx.authRateLimit.upsert({where:{key:cooldownKey},create:{key:cooldownKey,expiresAt:new Date(now.getTime()+COOLDOWN_MS)},update:{count:1,expiresAt:new Date(now.getTime()+COOLDOWN_MS)}});
    await tx.authRateLimit.deleteMany({where:{key:{startsWith:prefix}}});
    await tx.authRateLimit.create({data:{key:challengeKey,count:0,expiresAt:new Date(now.getTime()+OTP_TTL_MS)}});
    return true;
  });
  if (!reserved) return "limited";
  try { await send(email, code, purpose, locale); return "sent"; }
  catch {
    await prisma.authRateLimit.deleteMany({where:{key:challengeKey}});
    return "unavailable";
  }
}

async function signupKey(email: string, proof: string) {
  const { hmac } = await keyFor("register", email);
  return "otp:signup:" + hmac(JSON.stringify([email, proof]));
}

export async function confirmSignup(email: string, code: unknown) {
  const proof = "signup:" + randomBytes(32).toString("base64url");
  const key = await signupKey(email, proof);
  return await consumeEmailCode(email, "register", code, new Date(), key) ? proof : null;
}

/** Compare in constant time, allow at most five attempts, and consume once.
 * The update/delete is conditional, so parallel requests cannot replay a code. */
export async function consumeEmailCode(emailInput: unknown, purpose: OtpPurpose, codeInput: unknown, now = new Date(), receiptKey?: string): Promise<boolean> {
  const email = normalizeEmail(emailInput);
  if (!email || typeof codeInput !== "string") return false;
  if (purpose === "register" && /^signup:[\w-]{43}$/.test(codeInput)) {
    const key = await signupKey(email, codeInput);
    return (await prisma.authRateLimit.deleteMany({ where: { key, expiresAt: { gt: now } } })).count === 1;
  }
  if (!/^\d{6}$/.test(codeInput)) return false;
  const { prefix, hmac } = await keyFor(purpose, email);
  const row = await prisma.authRateLimit.findFirst({where:{key:{startsWith:prefix},expiresAt:{gt:now}},orderBy:{expiresAt:"desc"}});
  if (!row || row.count >= MAX_ATTEMPTS) return false;
  const [nonce, expected] = row.key.slice(prefix.length).split(":");
  if (!nonce || !expected || !/^[a-f0-9]{64}$/.test(expected)) return false;
  const actual = hmac("code:" + prefix + nonce + ":" + codeInput);
  const matches = timingSafeEqual(Buffer.from(expected,"hex"),Buffer.from(actual,"hex"));
  const where = {key:row.key,count:{lt:MAX_ATTEMPTS},expiresAt:{gt:now}};
  if (matches && receiptKey) {
    // Exchange the OTP atomically. The original expiry still applies.
    return (await prisma.authRateLimit.updateMany({ where, data: { key: receiptKey } })).count === 1;
  }
  if (matches) return (await prisma.authRateLimit.deleteMany({where})).count === 1;
  await prisma.authRateLimit.updateMany({where,data:{count:{increment:1}}});
  return false;
}

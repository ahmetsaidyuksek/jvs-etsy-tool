/** Preview always enforces both steps, even with stale or missing opt-in flags. */
export function requiresMfa(): boolean {
  return process.env.VERCEL_ENV === "preview" || process.env.AUTH_MFA_REQUIRED === "1";
}

export function requiresEmailVerification(): boolean {
  return requiresMfa() || process.env.AUTH_EMAIL_OTP_REQUIRED === "1";
}

export function needsEmailVerification(session: { emailVerified: boolean } | null): boolean {
  return requiresEmailVerification() && session !== null && !session.emailVerified;
}

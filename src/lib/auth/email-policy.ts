/** Required only when deliberately enabled in an environment with a verified sender. */
export function requiresEmailVerification(): boolean {
  return process.env.AUTH_EMAIL_OTP_REQUIRED === "1";
}
export function needsEmailVerification(session: { emailVerified: boolean } | null): boolean {
  return requiresEmailVerification() && session !== null && !session.emailVerified;
}

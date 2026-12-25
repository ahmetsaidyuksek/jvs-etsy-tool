"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { startSignIn, deleteSession, requestIp } from "@/lib/auth";
import { allowAuthAttempt, authenticateAccount, registerAccount } from "@/lib/auth/store";
import { isAuthConfigured } from "@/lib/session-token";
import { normalizeEmail, validPassword } from "@/lib/auth/password";
import { getT } from "@/lib/i18n/server";
import { requiresEmailVerification } from "@/lib/auth/email-policy";
import { personNames } from "@/lib/auth/profile";
import { browserRevision } from "@/lib/auth/browser-accounts";

export type LoginState = { error?: string } | undefined;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (formData.get("revision") !== await browserRevision()) redirect("/login");
  const { t } = await getT();
  if (!isAuthConfigured()) return { error: t("login.configMissing") };
  let next: string;
  try {
    if (!await allowAuthAttempt(await requestIp())) return { error: t("login.rateLimited") };
    const account = await authenticateAccount(formData.get("email"), formData.get("password"));
    if (!account) return { error: t("login.wrongPassword") };
    next = await startSignIn(account, "password", formData.get("next"));
  } catch { return { error: t("login.unavailable") }; }
  redirect(next);
}

export async function registerAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (formData.get("revision") !== await browserRevision()) redirect("/login");
  const { t } = await getT();
  if (!isAuthConfigured()) return { error: t("login.configMissing") };
  let next: string;
  const password = formData.get("password");
  const names=personNames(formData.get("firstName"),formData.get("lastName"));
  if(!names)return {error:t("authAccount.nameInvalid")};
  if (!normalizeEmail(formData.get("email"))) return { error: t("login.invalidEmail") };
  if (!validPassword(password)) return { error: t("login.passwordRules") };
  if (password !== formData.get("confirmation")) return { error: t("login.passwordMismatch") };
  try {
    if (!await allowAuthAttempt(await requestIp())) return { error: t("login.rateLimited") };
    const account = await registerAccount(formData.get("email"), names, password, formData.get("confirmation"), formData.get("code"), (await cookies()).get("team-invitation")?.value);
    if (!account) return { error: t(requiresEmailVerification()?"login.registrationCodeFailed":"login.registrationFailed") };
    next = await startSignIn(account, "password", formData.get("next") === "/invitation" ? "/invitation" : "/workspace");
  } catch { return { error: t("login.unavailable") }; }
  redirect(next);
}

export async function logoutAction(formData: FormData): Promise<void> {
  if (formData.get("revision") !== await browserRevision()) redirect("/login");
  await deleteSession();
  redirect("/login");
}

"use server";

import { redirect } from "next/navigation";
import { createSession, deleteSession, requestIp, safeNextPath } from "@/lib/auth";
import { allowAuthAttempt, authenticateAccount, registerAccount } from "@/lib/auth/store";
import { isAuthConfigured } from "@/lib/session-token";
import { normalizeEmail, validPassword } from "@/lib/auth/password";
import { getT } from "@/lib/i18n/server";
import { OWNER_WORKSPACE_ID } from "@/lib/workspace";
import { requiresEmailVerification } from "@/lib/auth/email-policy";
import { personNames } from "@/lib/auth/profile";

export type LoginState = { error?: string } | undefined;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const { t } = await getT();
  if (!isAuthConfigured()) return { error: t("login.configMissing") };
  let next: string;
  try {
    if (!await allowAuthAttempt(await requestIp())) return { error: t("login.rateLimited") };
    const account = await authenticateAccount(formData.get("email"), formData.get("password"));
    if (!account) return { error: t("login.wrongPassword") };
    await createSession(account, "password");
    next = account.workspaceId === OWNER_WORKSPACE_ID ? safeNextPath(formData.get("next")) : "/workspace";
  } catch { return { error: t("login.unavailable") }; }
  redirect(next);
}

export async function registerAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const { t } = await getT();
  if (!isAuthConfigured()) return { error: t("login.configMissing") };
  const password = formData.get("password");
  const names=personNames(formData.get("firstName"),formData.get("lastName"));
  if(!names)return {error:t("authAccount.nameInvalid")};
  if (!normalizeEmail(formData.get("email"))) return { error: t("login.invalidEmail") };
  if (!validPassword(password)) return { error: t("login.passwordRules") };
  if (password !== formData.get("confirmation")) return { error: t("login.passwordMismatch") };
  try {
    if (!await allowAuthAttempt(await requestIp())) return { error: t("login.rateLimited") };
    const account = await registerAccount(formData.get("email"), names, password, formData.get("confirmation"), formData.get("code"));
    if (!account) return { error: t(requiresEmailVerification()?"login.registrationCodeFailed":"login.registrationFailed") };
    await createSession(account, "password");
  } catch { return { error: t("login.unavailable") }; }
  redirect("/workspace");
}

export async function logoutAction(): Promise<void> {
  await deleteSession();
  redirect("/login");
}

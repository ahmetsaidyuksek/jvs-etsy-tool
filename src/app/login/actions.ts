"use server";

import { redirect } from "next/navigation";
import { createSession, deleteSession, requestIp, safeNextPath } from "@/lib/auth";
import { allowAuthAttempt, authenticateOwner, setupOwner } from "@/lib/auth/store";
import { isAuthConfigured } from "@/lib/session-token";
import { normalizeEmail, validPassword } from "@/lib/auth/password";
import { getT } from "@/lib/i18n/server";

export type LoginState = { error?: string } | undefined;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const { t } = await getT();
  if (!isAuthConfigured()) return { error: t("login.configMissing") };
  try {
    if (!await allowAuthAttempt(await requestIp())) return { error: t("login.rateLimited") };
    const account = await authenticateOwner(formData.get("email"), formData.get("password"));
    if (!account) return { error: t("login.wrongPassword") };
    await createSession(account, "password");
  } catch { return { error: t("login.unavailable") }; }
  redirect(safeNextPath(formData.get("next")));
}

export async function setupAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const { t } = await getT();
  if (!isAuthConfigured() || !process.env.APP_PASSWORD) return { error: t("login.configMissing") };
  const password = formData.get("password");
  if (!normalizeEmail(formData.get("email"))) return { error: t("login.invalidEmail") };
  if (!validPassword(password)) return { error: t("login.passwordRules") };
  if (password !== formData.get("confirmation")) return { error: t("login.passwordMismatch") };
  try {
    if (!await allowAuthAttempt(await requestIp())) return { error: t("login.rateLimited") };
    const account = await setupOwner(formData.get("email"), formData.get("bootstrap"), password, formData.get("confirmation"));
    if (!account) return { error: t("login.setupFailed") };
    await createSession(account, "password");
  } catch { return { error: t("login.unavailable") }; }
  redirect("/settings/account");
}

export async function logoutAction(): Promise<void> {
  await deleteSession();
  redirect("/login");
}

"use server";

import { redirect } from "next/navigation";
import { createSession, deleteSession, requestIp, requireAccountSession } from "@/lib/auth";
import { allowAuthAttempt, canLinkGoogle, changeAccountPassword, revokeAllSessions, unlinkGoogle } from "@/lib/auth/store";
import { validPassword } from "@/lib/auth/password";
import { getT } from "@/lib/i18n/server";
export type AccountState = { error?: string } | undefined;

export async function changePasswordAction(_prev: AccountState, formData: FormData): Promise<AccountState> {
  const session = await requireAccountSession();
  const { t } = await getT();
  const password = formData.get("password");
  if (!validPassword(password)) return { error: t("login.passwordRules") };
  if (password !== formData.get("confirmation")) return { error: t("login.passwordMismatch") };
  try {
    if (!await allowAuthAttempt(await requestIp())) return { error: t("login.rateLimited") };
    const account = await changeAccountPassword(session, formData.get("current"), password, formData.get("confirmation"));
    if (!account) return { error: t("authAccount.passwordChangeFailed") };
    await createSession(account, "password");
  } catch { return { error: t("login.unavailable") }; }
  redirect("/settings/account?password=changed");
}
export async function logoutAllAction(): Promise<void> {
  const session = await requireAccountSession();
  await revokeAllSessions(session);
  await deleteSession();
  redirect("/login");
}
export async function unlinkGoogleAction(): Promise<void> {
  const session = await requireAccountSession();
  if (!canLinkGoogle(session)) redirect("/settings/account?google=reauth");
  const account = await unlinkGoogle(session);
  if (!account) redirect("/settings/account?google=failed");
  await createSession(account, "password");
  redirect("/settings/account?google=unlinked");
}

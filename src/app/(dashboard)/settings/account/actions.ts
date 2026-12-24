"use server";

import { redirect } from "next/navigation";
import { createSession, deleteSession, requestIp, requireSession } from "@/lib/auth";
import { allowAuthAttempt, canLinkGoogle, changeOwnerPassword, revokeAllSessions, unlinkGoogle } from "@/lib/auth/store";
import { validPassword } from "@/lib/auth/password";
import { getT } from "@/lib/i18n/server";

export type AccountState = { error?: string } | undefined;

export async function changePasswordAction(_prev: AccountState, formData: FormData): Promise<AccountState> {
  const session = await requireSession();
  const { t } = await getT();
  const password = formData.get("password");
  if (!validPassword(password)) return { error: t("login.passwordRules") };
  if (password !== formData.get("confirmation")) return { error: t("login.passwordMismatch") };
  try {
    if (!await allowAuthAttempt(await requestIp())) return { error: t("login.rateLimited") };
    const owner = await changeOwnerPassword(session, formData.get("current"), password, formData.get("confirmation"));
    if (!owner) return { error: t("login.wrongPassword") };
    await createSession(owner, "password");
  } catch { return { error: t("login.unavailable") }; }
  redirect("/settings/account?password=changed");
}

export async function logoutAllAction(): Promise<void> {
  const session = await requireSession();
  await revokeAllSessions(session);
  await deleteSession();
  redirect("/login");
}

export async function unlinkGoogleAction(): Promise<void> {
  const session = await requireSession();
  if (!canLinkGoogle(session)) redirect("/settings/account?google=reauth");
  const owner = await unlinkGoogle(session);
  if (!owner) redirect("/settings/account?google=failed");
  await createSession(owner, "password");
  redirect("/settings/account?google=unlinked");
}

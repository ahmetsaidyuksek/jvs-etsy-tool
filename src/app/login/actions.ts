"use server";

import { redirect } from "next/navigation";
import { checkPassword, createSession, deleteSession } from "@/lib/auth";
import { isAuthConfigured } from "@/lib/session-token";
import { getT } from "@/lib/i18n/server";

export type LoginState = { error?: string } | undefined;

function safeNextPath(next: unknown): string {
  if (
    typeof next === "string" &&
    next.startsWith("/") &&
    !next.startsWith("//") &&
    // Ters bölü ve kontrol karakterleri (sekme vb.) tarayıcıda silinip "//evil.com" üretebilir.
    !/[\\\u0000-\u001f\u007f]/.test(next)
  ) {
    return next;
  }
  return "/";
}

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const { t } = await getT();
  if (!isAuthConfigured()) {
    return { error: t("login.configMissing") };
  }
  const password = formData.get("password");
  if (typeof password !== "string" || !checkPassword(password)) {
    await new Promise((r) => setTimeout(r, 1000)); // kaba kuvvet yavaşlatma
    return { error: t("login.wrongPassword") };
  }
  await createSession();
  redirect(safeNextPath(formData.get("next")));
}

export async function logoutAction(): Promise<void> {
  await deleteSession();
  redirect("/login");
}

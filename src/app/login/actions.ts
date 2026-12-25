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

import { confirmSignup } from "@/lib/auth/email-otp";
import { readStep, sealStep } from "@/lib/auth/sign-in-step";
import { requestRegistrationCode } from "./email-actions";

export type LoginState = {
  error?: string;
  stage?: "code" | "names" | "password";
  email?: string;
  ticket?: string;
  sent?: boolean;
} | undefined;

export async function loginAction(prev: LoginState, form: FormData) {
  return advance(prev, form, false);
}

export async function registerAction(prev: LoginState, form: FormData) {
  return advance(prev, form, true);
}

async function advance(prev: LoginState, form: FormData, registration: boolean): Promise<LoginState> {
  const revision = await browserRevision();
  if (form.get("revision") !== revision) redirect("/login");
  const { t } = await getT();
  if (!isAuthConfigured()) return { error: t("login.configMissing") };
  const invitation = registration ? (await cookies()).get("team-invitation")?.value : undefined;
  const needsCode = registration && (requiresEmailVerification() || !!invitation);
  let next: string;
  try {
    if (form.get("intent") === "change") return undefined;
    if (!prev?.ticket) {
      const email = normalizeEmail(form.get("email"));
      if (!email) return { error: t("login.invalidEmail") };
      if (needsCode) {
        const sent = await requestRegistrationCode(undefined, form);
        if (!sent?.sent) return { error: sent?.error ?? t("login.emailUnavailable"), email };
      }
      const stage = needsCode ? "code" : registration ? "names" : "password";
      const ticket = await sealStep({ email, stage, revision, invitation, registration });
      return { stage, email, ticket, sent: needsCode };
    }
    const step = await readStep(prev.ticket, registration, revision, invitation);
    if (!step) return { error: t("login.mfaExpired") };
    const { email, stage } = step;
    const fail = (error: string) => ({ email, stage, ticket: prev.ticket, error });
    if (stage === "code" && form.get("intent") === "resend") {
      form.set("email", email);
      const result = await requestRegistrationCode(undefined, form);
      if (!result?.sent) return fail(result?.error ?? t("login.emailUnavailable"));
      return { email, stage, ticket: prev.ticket, sent: true };
    }
    if (stage !== "names" && !await allowAuthAttempt(await requestIp())) return fail(t("login.rateLimited"));
    if (stage === "code") {
      const proof = await confirmSignup(email, form.get("code"));
      if (!proof) return fail(t("login.codeInvalid"));
      return { stage: "names", email, ticket: await sealStep({ ...step, proof, stage: "names" }) };
    }
    if (needsCode && !step.proof) return { error: t("login.codeInvalid") };
    if (stage === "names") {
      const names = personNames(form.get("firstName"), form.get("lastName"));
      if (!names) return fail(t("authAccount.nameInvalid"));
      return { stage: "password", email, ticket: await sealStep({ ...step, names, stage: "password" }) };
    }
    const password = form.get("password");
    if (registration) {
      if (!step.names) return { error: t("authAccount.nameInvalid") };
      if (!validPassword(password)) return fail(t("login.passwordRules"));
      if (password !== form.get("confirmation")) return fail(t("login.passwordMismatch"));
      const account = await registerAccount(email, step.names, password, form.get("confirmation"), step.proof, invitation);
      if (!account) return { error: t(needsCode ? "login.registrationCodeFailed" : "login.registrationFailed") };
      next = await startSignIn(account, "password", form.get("next") === "/invitation" ? "/invitation" : "/workspace");
    } else {
      const account = await authenticateAccount(email, password);
      if (!account) return fail(t("login.wrongPassword"));
      next = await startSignIn(account, "password", form.get("next"));
    }
  } catch { return { error: t("login.unavailable") }; }
  redirect(next);
}

export async function logoutAction(formData: FormData): Promise<void> {
  if (formData.get("revision") !== await browserRevision()) redirect("/login");
  await deleteSession();
  redirect("/login");
}

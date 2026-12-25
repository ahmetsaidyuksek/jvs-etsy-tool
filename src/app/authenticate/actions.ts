"use server";

import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, requestIp, safeNextPath } from "@/lib/auth";
import { CHALLENGE_COOKIE, challengeView, confirmRecoveryEmail, confirmChallengeEmail, finishChallenge, recoverChallenge } from "@/lib/auth/mfa";
import { notifyAuthenticatorChange, sendEmailCode } from "@/lib/auth/email-otp";
import { allowAuthAttempt } from "@/lib/auth/store";
import { authStages } from "@/lib/i18n/dictionaries/auth-stages";
import { getT } from "@/lib/i18n/server";
import { challengeRevision } from "@/lib/auth/browser-accounts";

export type ChallengeState = { message: string; error?: boolean } | undefined;

export async function challengeAction(_prev: ChallengeState, form: FormData): Promise<ChallengeState> {
  if (form.get("revision") !== await challengeRevision()) redirect("/login");
  const { t, locale } = await getT();
  const token = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  let destination = "/authenticate";
  try {
    if (!await allowAuthAttempt(await requestIp())) return { error: true, message: t("login.rateLimited") };
    const view = await challengeView(token);
    if (!view) return { error: true, message: t("login.mfaExpired") };
    const code = form.get("code");
    const intent = form.get("intent");
    if (view.stage === "login" && intent === "send" && token && !view.recoveryVerified) {
      const scope = createHash("sha256").update(token).digest("hex");
      const status = await sendEmailCode(view.email, `recover:${scope}`, locale);
      if (status === "sent") return { message: t("login.codeSent") };
      return { error: true, message: t(status === "limited" ? "login.codeLimited" : "login.emailUnavailable") };
    }
    if (view.stage === "email") {
      if (form.get("intent") === "send") {
        const status = await sendEmailCode(view.email, "verify", locale);
        if (status === "sent") return { message: t("login.codeSent") };
        return { error: true, message: t(status === "limited" ? "login.codeLimited" : "login.emailUnavailable") };
      }
      if (!await confirmChallengeEmail(token, code)) return { error: true, message: t("login.codeInvalid") };
    } else if (view.stage === "login" && intent === "confirm-recovery") {
      if (!await confirmRecoveryEmail(token, code)) return { error: true, message: t("login.codeInvalid") };
      destination = "/authenticate?recovery=1";
    } else if (view.stage === "login" && intent === "recover") {
      if (!view.recoveryVerified || !await recoverChallenge(token, form.get("backup"))) return { error: true, message: authStages[locale].invalid };
      // Mail delivery must not lock the owner out after a single-use code was consumed.
      await notifyAuthenticatorChange(view.email, locale).catch(() => console.warn("Authenticator notification unavailable"));
    } else {
      if (view.stage === "setup" && form.get("saved") !== "yes") return { error: true, message: t("login.mfaSaved") };
      const result = await finishChallenge(token, code);
      if (!result) return { error: true, message: t("login.mfaInvalid") };
      const restored=await createSession(result.account, result.method, result.verifiedAt);
      destination = restored && result.next==="/workspace" ? "/" : safeNextPath(result.next);
    }
  } catch { return { error: true, message: t("login.unavailable") }; }
  redirect(destination);
}

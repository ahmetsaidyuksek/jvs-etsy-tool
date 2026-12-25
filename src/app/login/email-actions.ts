"use server";

import { cookies } from "next/headers";
import { canRegisterByInvitation } from "@/lib/team/invite";
import { redirect } from "next/navigation";
import { getSession, createSession, deleteSession, requestIp } from "@/lib/auth";
import { allowAuthAttempt, canRegister, verifyAccountEmail, resetPasswordWithCode } from "@/lib/auth/store";
import { emailOtpConfigured, sendEmailCode, type OtpPurpose } from "@/lib/auth/email-otp";
import { normalizeEmail, validPassword } from "@/lib/auth/password";
import { requiresEmailVerification } from "@/lib/auth/email-policy";
import { getT } from "@/lib/i18n/server";
import { prisma } from "@/lib/db";
import { browserRevision } from "@/lib/auth/browser-accounts";
export type EmailFlowState = { error?: string; email?: string; sent?: boolean } | undefined;

async function requestCode(formData: FormData, purpose: OtpPurpose): Promise<EmailFlowState> {
  if (formData.get("revision") !== await browserRevision()) redirect("/login");
  const {t,locale}=await getT();
  if (!requiresEmailVerification() || !emailOtpConfigured()) return {error:t("login.emailUnavailable")};
  const session = purpose === "verify" ? await getSession() : null;
  if (purpose === "verify" && (!session || session.emailVerified)) return {error:t("login.emailUnavailable")};
  const email=purpose === "verify" ? session!.email : normalizeEmail(formData.get("email"));
  if (!email) return {error:t("login.invalidEmail")};
  try {
    if (!await allowAuthAttempt(await requestIp())) return {error:t("login.rateLimited"),email};
    if (purpose==="register" && !await canRegister() && !await canRegisterByInvitation((await cookies()).get("team-invitation")?.value, email)) return {error:t("login.registrationClosed")};
    const account=purpose==="verify" ? null : await prisma.authAccount.findUnique({where:{email},select:{id:true}});
    // Keep the response generic for an existing registration or unknown reset email.
    if ((purpose==="register" && account) || (purpose==="reset" && !account)) return {email,sent:true};
    const result=await sendEmailCode(email,purpose,locale);
    if(result==="limited") return {email,error:t("login.codeLimited")};
    if(result==="unavailable") return {email,error:t("login.emailUnavailable")};
    return {email,sent:true};
  } catch { return {email,error:t("login.emailUnavailable")}; }
}
export async function requestRegistrationCode(_prev:EmailFlowState, form:FormData){return requestCode(form,"register");}
export async function requestResetCode(_prev:EmailFlowState, form:FormData){return requestCode(form,"reset");}
export async function requestVerifyCode(_prev:EmailFlowState, form:FormData){return requestCode(form,"verify");}

export async function verifyEmailAction(_prev:EmailFlowState, form:FormData):Promise<EmailFlowState>{
  if (form.get("revision") !== await browserRevision()) redirect("/login");
  const {t}=await getT();
  const session=await getSession();
  if(!session) redirect("/login");
  if(session.emailVerified) redirect(session.legacyAccess?"/":"/workspace");
  try {
    if(!await allowAuthAttempt(await requestIp())) return {error:t("login.rateLimited")};
    const account=await verifyAccountEmail(session,form.get("code"));
    if(!account) return {error:t("login.codeInvalid")};
    await createSession(account,session.method);
  } catch {return {error:t("login.unavailable")};}
  redirect(session.legacyAccess?"/":"/workspace");
}
export async function resetPasswordAction(_prev:EmailFlowState,form:FormData):Promise<EmailFlowState>{
  if (form.get("revision") !== await browserRevision()) redirect("/login");
  const {t}=await getT();
  if(!requiresEmailVerification()) return {error:t("login.emailUnavailable")};
  const password=form.get("password");
  if(!validPassword(password)) return {error:t("login.passwordRules")};
  if(password!==form.get("confirmation")) return {error:t("login.passwordMismatch")};
  let keepActive=false;
  try {
    if(!await allowAuthAttempt(await requestIp())) return {error:t("login.rateLimited")};
    if(!await resetPasswordWithCode(form.get("email"),form.get("code"),password,form.get("confirmation"))) return {error:t("login.codeInvalid")};
    const active=await getSession();
    keepActive=!!active && active.email!==normalizeEmail(form.get("email"));
    if(!keepActive) await deleteSession();
  } catch {return {error:t("login.unavailable")};}
  const query = new URLSearchParams({reset:"success"});
  if (keepActive) query.set("add","1");
  if (form.get("next")==="/invitation") query.set("next","/invitation");
  redirect("/login?"+query.toString());
}

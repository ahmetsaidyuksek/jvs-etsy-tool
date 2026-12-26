"use server";
import {revalidatePath} from "next/cache";
import {requireAccountSession,requestIp} from "@/lib/auth";
import {browserRevision} from "@/lib/auth/browser-accounts";
import {allowAuthAttempt} from "@/lib/auth/store";
import {requestEmailChange,confirmEmailChange} from "@/lib/auth/change-email";
import {sendSecurityEmail} from "@/lib/auth/email-otp";
import {getT} from "@/lib/i18n/server";
import {emailChange} from "@/lib/i18n/dictionaries/email-change";

export async function changeEmailAction(revision:string,form:FormData){
  const session=await requireAccountSession();
  const {locale,t}=await getT(),d=emailChange[locale];
  if(revision!==await browserRevision())return {error:d.invalid};
  const address=form.get("address");
  try{
    if(!await allowAuthAttempt(await requestIp()))return {error:t("login.rateLimited")};
    if(form.get("step")==="request"){
      const result=await requestEmailChange(session,address,form.get("password"),locale);
      if(result==="sent")return {sent:true as const};
      return {error:result==="limited"?t("login.codeLimited"):result==="invalid"?d.invalid:t("login.emailUnavailable")};
    }
    if(form.get("step")!=="verify"||!await confirmEmailChange(session,address,form.get("code"))){
      return {error:t("login.codeInvalid")};
    }
  }catch{return {error:t("login.unavailable")};}
  await sendSecurityEmail(session.email,d.notice,d.body).catch(()=>undefined);
  revalidatePath("/","layout");
  return {done:true as const};
}

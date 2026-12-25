"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSession, deleteSession, requestIp, requireAccountSession } from "@/lib/auth";
import { allowAuthAttempt, changeAccountPassword, updateAccountNames } from "@/lib/auth/store";
import { endSessions, type SessionResult } from "@/lib/auth/session-list";
import { validPassword } from "@/lib/auth/password";
import { personNames } from "@/lib/auth/profile";
import { contactPhone } from "@/lib/auth/contact";
import { ownerLabels } from "@/lib/i18n/dictionaries/owner-workspace";
import { getT } from "@/lib/i18n/server";
export type AccountState={error?:string}|undefined;

export async function updateProfileAction(_prev:AccountState,form:FormData):Promise<AccountState>{
 const session=await requireAccountSession();const {t}=await getT();
 const names=personNames(form.get("firstName"),form.get("lastName"));
 const phone=contactPhone(form.get("phone"));
 if(phone===null)return {error:ownerLabels[(await getT()).locale].invalid};
 if(!names)return {error:t("authAccount.nameInvalid")};
 try{
   if(!await allowAuthAttempt(await requestIp()))return {error:t("login.rateLimited")};
   if(!await updateAccountNames(session,names.firstName,names.lastName,phone))return {error:t("authAccount.nameInvalid")};
 }catch{return {error:t("login.unavailable")};}
 revalidatePath("/","layout");
 redirect("/account?profile=saved");
}
export async function changePasswordAction(_prev:AccountState,formData:FormData):Promise<AccountState>{
 const session=await requireAccountSession();const {t}=await getT();
 const password=formData.get("password");
 if(!validPassword(password))return {error:t("login.passwordRules")};
 if(password!==formData.get("confirmation"))return {error:t("login.passwordMismatch")};
 try{
   if(!await allowAuthAttempt(await requestIp()))return {error:t("login.rateLimited")};
   const account=await changeAccountPassword(session,formData.get("current"),password,formData.get("confirmation"));
   if(!account)return {error:t("authAccount.passwordChangeFailed")};
   await createSession(account,"password",session.mfaVerifiedAt ?? undefined);
 }catch{return {error:t("login.unavailable")};}
 redirect("/account?password=changed");
}
export async function endSessionAction(target:string,code:string):Promise<SessionResult>{
 const session=await requireAccountSession();
 let result:SessionResult;
 try{
   if(!await allowAuthAttempt(await requestIp()))return "limited";
   result=await endSessions(session,target,code);
 }catch{return "unavailable";}
 if(result==="signedOut"){
   await deleteSession();
   redirect("/login");
 }
 if(result==="ended" || result==="changed")revalidatePath("/account/sessions");
 return result;
}

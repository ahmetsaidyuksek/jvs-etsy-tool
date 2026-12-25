"use client";
import {useActionState} from "react";
import { Save } from "lucide-react";
import {useT,useLocale} from "@/lib/i18n/client";
import {ownerLabels} from "@/lib/i18n/dictionaries/owner-workspace";
import {usePendingFeedback} from "@/lib/ux/pending";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {changePasswordAction,updateProfileAction} from "./actions";

export function ProfileForm({firstName,lastName,email,phone}:{firstName:string;lastName:string;email:string;phone:string}){
 const d=ownerLabels[useLocale()];
 const t=useT();const [state,action,pending]=useActionState(updateProfileAction,undefined);usePendingFeedback(pending);
 return <form action={action} className="space-y-5">
  <div className="grid sm:grid-cols-2 gap-4">
   <div className="space-y-2"><Label htmlFor="first-name">{t("authAccount.firstName")}</Label><Input id="first-name" name="firstName" autoComplete="given-name" defaultValue={firstName} maxLength={80} required/></div>
   <div className="space-y-2"><Label htmlFor="last-name">{t("authAccount.lastName")}</Label><Input id="last-name" name="lastName" autoComplete="family-name" defaultValue={lastName} maxLength={80} required/></div>
   <div className="space-y-2 sm:col-span-2"><Label htmlFor="email-address">{t("login.email")}</Label><Input id="email-address" value={email} readOnly className="bg-muted/50 text-muted-foreground"/><p className="text-xs text-muted-foreground">{t("authAccount.emailReadOnly")}</p></div>
   <div className="space-y-2 sm:col-span-2"><Label htmlFor="contact-phone">{d.phone}</Label><Input id="contact-phone" name="phone" type="tel" autoComplete="tel" defaultValue={phone} maxLength={36} placeholder="+90 555 000 0000" aria-describedby="phone-hint"/><p id="phone-hint" className="text-xs text-muted-foreground">{d.phoneHint}</p></div>
  </div>
  {state?.error&&<p role="alert" className="text-sm text-destructive">{state.error}</p>}
  <div className="flex justify-end"><Button type="submit" busy={pending}><Save/>{t("authAccount.saveProfile")}</Button></div>
 </form>;
}
export function AccountPasswordForm({hasPassword}:{hasPassword:boolean}){
 const t=useT();const [state,action,pending]=useActionState(changePasswordAction,undefined);usePendingFeedback(pending);
 return <form action={action} className="space-y-4">
  {hasPassword&&<div className="space-y-2"><Label htmlFor="current">{t("authAccount.currentPassword")}</Label><Input id="current" name="current" type="password" autoComplete="current-password" maxLength={1024} required/></div>}
  <div className="grid sm:grid-cols-2 gap-4">
   <div className="space-y-2"><Label htmlFor="new-password">{t("login.newPassword")}</Label><Input id="new-password" name="password" type="password" autoComplete="new-password" minLength={15} maxLength={128} required/><p className="text-xs text-muted-foreground">{t("login.passwordRules")}</p></div>
   <div className="space-y-2"><Label htmlFor="confirm-password">{t("login.confirmPassword")}</Label><Input id="confirm-password" name="confirmation" type="password" autoComplete="new-password" minLength={15} maxLength={128} required/></div>
  </div>
  {state?.error&&<p role="alert" className="text-sm text-destructive">{state.error}</p>}
  <div className="flex justify-end"><Button type="submit" busy={pending}>{hasPassword?t("authAccount.changePassword"):t("authAccount.setPassword")}</Button></div>
 </form>;
}

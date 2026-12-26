"use client";
import {type ReactNode,useActionState} from "react";
import { LogOut, Save } from "lucide-react";
import {useT} from "@/lib/i18n/client";
import {useBrowserAccounts} from "@/components/browser-accounts";
import type {BrowserAccounts} from "@/lib/auth/browser-accounts";
import {usePendingFeedback} from "@/lib/ux/pending";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {changePasswordAction,updateProfileAction} from "./actions";

export function SignOut({accounts}:{accounts:BrowserAccounts}){
 const {pending,run}=useBrowserAccounts(accounts);
 const t=useT();
 return <Button type="button" variant="outline" busy={pending} onClick={()=>run("logout")}><LogOut/>{t("authAccount.signOut")}</Button>;
}

export function ProfileForm({firstName,lastName,children}:{firstName:string;lastName:string;children:ReactNode}){
 const t=useT();const [state,action,pending]=useActionState(updateProfileAction,undefined);usePendingFeedback(pending);
 return <div className="flex flex-1 flex-col gap-4">
  <form id="profile-names" action={action} className="space-y-4">
   <div className="grid sm:grid-cols-2 gap-4">
    <div className="space-y-2"><Label htmlFor="first-name">{t("authAccount.firstName")}</Label><Input id="first-name" name="firstName" autoComplete="given-name" defaultValue={firstName} maxLength={80} required/></div>
    <div className="space-y-2"><Label htmlFor="last-name">{t("authAccount.lastName")}</Label><Input id="last-name" name="lastName" autoComplete="family-name" defaultValue={lastName} maxLength={80} required/></div>
   </div>
   {state?.error&&<p role="alert" className="text-sm text-destructive">{state.error}</p>}
  </form>
  {children}
  <div className="mt-auto flex justify-end"><Button type="submit" form="profile-names" busy={pending}><Save/>{t("authAccount.saveProfile")}</Button></div>
 </div>;
}
export function AccountPasswordForm({hasPassword}:{hasPassword:boolean}){
 const t=useT();const [state,action,pending]=useActionState(changePasswordAction,undefined);usePendingFeedback(pending);
 return <form action={action} className="flex flex-1 flex-col gap-4">
  {hasPassword&&<div className="space-y-2"><Label htmlFor="current">{t("authAccount.currentPassword")}</Label><Input id="current" name="current" type="password" autoComplete="current-password" maxLength={1024} required/></div>}
  <div className="grid sm:grid-cols-2 gap-4">
   <div className="space-y-2"><Label htmlFor="new-password">{t("login.newPassword")}</Label><Input id="new-password" name="password" type="password" autoComplete="new-password" minLength={15} maxLength={128} required/><p className="text-xs text-muted-foreground">{t("login.passwordRules")}</p></div>
   <div className="space-y-2"><Label htmlFor="confirm-password">{t("login.confirmPassword")}</Label><Input id="confirm-password" name="confirmation" type="password" autoComplete="new-password" minLength={15} maxLength={128} required/></div>
  </div>
  {state?.error&&<p role="alert" className="text-sm text-destructive">{state.error}</p>}
  <div className="mt-auto flex justify-end"><Button type="submit" busy={pending}>{hasPassword?t("authAccount.changePassword"):t("authAccount.setPassword")}</Button></div>
 </form>;
}

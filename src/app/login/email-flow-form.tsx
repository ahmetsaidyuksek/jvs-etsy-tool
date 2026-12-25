"use client";

import { useActionState } from "react";
import Link from "@/components/ui/navigation-link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import { usePendingFeedback } from "@/lib/ux/pending";
import { useSearchParams } from "next/navigation";
import { logoutAction } from "./actions";
import { requestVerifyCode, requestResetCode, verifyEmailAction, resetPasswordAction } from "./email-actions";

export function CodeField() {
  const t=useT();
  return <div className="space-y-2"><Label htmlFor="code">{t("login.verificationCode")}</Label>
    <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} className="h-11 tracking-[0.25em]" required />
    <p className="text-xs text-muted-foreground">{t("login.codeHint")}</p>
  </div>;
}
export function EmailFlowForm({ mode, email, revision }: {mode:"verify"|"reset";email?:string;revision:string}) {
  const t=useT();
  const [sendState,sendAction,sending]=useActionState(mode==="verify"?requestVerifyCode:requestResetCode,undefined);
  const [state,action,pending]=useActionState(mode==="verify"?verifyEmailAction:resetPasswordAction,undefined);
  usePendingFeedback(sending||pending);
  const params = useSearchParams();
  const recipient=mode==="verify"?email:sendState?.email;
  const query = new URLSearchParams();
  if(params.get("add")==="1") query.set("add","1");
  if(params.get("next")==="/invitation") query.set("next","/invitation");
  return <div className="space-y-4">
    <form action={sendAction} className="space-y-3">
      <input type="hidden" name="revision" value={revision}/>
      <Label htmlFor="recipient">{t("login.email")}</Label>
      <Input id="recipient" name="email" type="email" autoComplete="email" defaultValue={recipient} readOnly={mode==="verify"||!!sendState?.sent} className="h-11" required/>
      <Button type="submit" variant="outline" busy={sending} disabled={sending||pending} className="w-full h-11">{sendState?.sent?t("login.resendCode"):t("login.sendCode")}</Button>
      {sendState?.sent&&<p role="status" className="text-sm text-muted-foreground">{t("login.codeSent")}</p>}
      {sendState?.error&&<p role="alert" className="text-sm text-destructive">{sendState.error}</p>}
    </form>
    {sendState?.sent && <form action={action} className="space-y-4">
      <input type="hidden" name="revision" value={revision}/>
      <input type="hidden" name="email" value={recipient??""}/>
      <input type="hidden" name="next" value={params.get("next")??""}/>
      <CodeField/>
      {mode==="reset"&&<>
        <div className="space-y-2"><Label htmlFor="password">{t("login.password")}</Label><Input id="password" name="password" type="password" autoComplete="new-password" minLength={15} maxLength={128} required className="h-11"/><p className="text-xs text-muted-foreground">{t("login.passwordRules")}</p></div>
        <div className="space-y-2"><Label htmlFor="confirmation">{t("login.confirmPassword")}</Label><Input id="confirmation" name="confirmation" type="password" autoComplete="new-password" minLength={15} maxLength={128} required className="h-11"/></div>
      </>}
      {state?.error&&<p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" className="w-full h-11" busy={pending} disabled={pending||sending}>{t(mode==="verify"?"login.verifyEmail":"login.resetPassword")}</Button>
    </form>}
    {mode==="verify"?<form action={logoutAction}><input type="hidden" name="revision" value={revision}/><Button variant="ghost" type="submit" className="w-full">{t("login.backToLogin")}</Button></form>:<Link href={query.size ? "/login?"+query.toString() : "/login"} className={buttonVariants({variant:"ghost",className:"w-full"})}>{t("login.backToLogin")}</Link>}
  </div>;
}

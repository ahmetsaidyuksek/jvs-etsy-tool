"use client";

import Link from "@/components/ui/navigation-link";
import { usePendingFeedback } from "@/lib/ux/pending";
import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocale, useT } from "@/lib/i18n/client";
import { loginAction, registerAction } from "./actions";
import { authStages } from "@/lib/i18n/dictionaries/auth-stages";
import { CodeField } from "./email-flow-form";

export function LoginForm({ registration, registrationOpen, googleConfigured, otpRequired, revision }: { registration: boolean; registrationOpen: boolean; googleConfigured: boolean; otpRequired: boolean; revision:string }) {
  const [state, action, pending] = useActionState(registration ? registerAction : loginAction, undefined);
  const labels = authStages[useLocale()];
  const stage = state?.stage ?? "email";
  const email = state?.email;
  usePendingFeedback(pending);
  const [show, setShow] = useState(false);
  const t = useT();
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  const query = new URLSearchParams();
  if(params.get("add")==="1")query.set("add","1");
  if(next==="/invitation")query.set("next",next);
  const suffix=query.size ? "?"+query.toString() : "";
  const googleError = params.get("google");
  const error = params.get("challenge") === "expired" ? t("login.mfaExpired") : googleError === "not-linked" ? t("login.googleNotLinked") : googleError ? t("login.googleFailed") : null;

  if (registration && !registrationOpen) return <div className="space-y-4">
    <p role="status" className="text-sm text-muted-foreground">{t("login.registrationClosed")}</p>
    <Link href={"/login"+suffix} className={buttonVariants({ variant: "outline", className: "w-full" })}>{t("login.submit")}</Link>
  </div>;

  return <div className="space-y-4">
    {stage === "email" && error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {stage === "email" && googleConfigured && <>
      <a className={buttonVariants({ variant: "outline", className: "w-full h-11" })} href={"/api/auth/google/start?next=" + encodeURIComponent(next)}>
        <span className="font-bold text-base leading-none" aria-hidden="true">G</span> {registration ? t("login.googleRegister") : t("login.google")}
      </a>
      <div className="flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />{t("login.or")}<span className="h-px flex-1 bg-border" /></div>
    </>}
    {stage === "email" && params.get("reset")==="success"&&<p role="status" className="text-sm text-muted-foreground">{t("login.resetSuccess")}</p>}
    {stage !== "email" && <div className="flex flex-wrap items-center gap-2 justify-between rounded-lg bg-muted px-3 py-2 text-sm">
      <span className="break-all">{email}</span>
      <form action={action}>
        <input type="hidden" name="revision" value={revision}/>
        <Button variant="link" type="submit" name="intent" value="change" className="px-0" disabled={pending}>{labels.change}</Button>
      </form>
    </div>}
    <form key={stage} action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="revision" value={revision} />
      {stage === "names" && <>
        <h2 className="font-semibold">{labels.names}</h2>
        <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label htmlFor="first-name">{t("authAccount.firstName")}</Label><Input id="first-name" name="firstName" autoComplete="given-name" maxLength={80} className="h-11" required/></div>
        <div className="space-y-2"><Label htmlFor="last-name">{t("authAccount.lastName")}</Label><Input id="last-name" name="lastName" autoComplete="family-name" maxLength={80} className="h-11" required/></div>
      </div></>}
      {stage === "code" && <>
        {state?.sent && <p role="status" className="text-sm text-muted-foreground">{t("login.codeSent")}</p>}
        <CodeField/>
      </>}
      {stage === "email" && <div className="space-y-2"><Label htmlFor="email">{t("login.email")}</Label>
        <Input id="email" name="email" defaultValue={email} type="email" autoComplete="username" maxLength={254} className="h-11" required /></div>}
      {stage === "password" && <>
      <input type="hidden" name="email" autoComplete="username" value={email}/>
      <div className="space-y-2">
        <Label htmlFor="password">{t("login.password")}</Label>
        <div className="relative">
          <Input id="password" name="password" type={show ? "text" : "password"} autoComplete={registration ? "new-password" : "current-password"}
            required minLength={registration ? 15 : undefined} maxLength={registration ? 128 : 1024} className="pr-10 h-11" aria-invalid={state?.error ? true : undefined} />
          <Button type="button" variant="ghost" size="icon-sm" className="absolute top-0.5 right-0.5"
            aria-label={show ? t("login.hidePassword") : t("login.showPassword")} onClick={() => setShow(v => !v)}>{show ? <EyeOff /> : <Eye />}</Button>
        </div>
        {registration && <p className="text-xs text-muted-foreground">{t("login.passwordRules")}</p>}
      </div>
      {registration && <div className="space-y-2"><Label htmlFor="confirmation">{t("login.confirmPassword")}</Label>
        <Input id="confirmation" name="confirmation" type={show ? "text" : "password"} autoComplete="new-password" minLength={15} maxLength={128} className="h-11" required /></div>}
      {!registration&&otpRequired&&<Link href={"/forgot-password"+suffix} className="block text-right text-sm text-primary hover:underline">{t("login.forgotPassword")}</Link>}
      </>}
      {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" className="w-full h-11" busy={pending} disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        {stage === "password" ? (registration ? t("login.createAccount") : t("login.submit")) :
          stage === "code" ? t("login.verifyEmail") : stage === "email" && registration && otpRequired ? t("login.sendCode") : labels.next}
      </Button>
      {stage === "code" && <Button type="submit" name="intent" value="resend" variant="ghost" formNoValidate className="w-full" disabled={pending}>{t("login.resendCode")}</Button>}
    </form>
    <div className="space-y-2 border-t pt-4">
      <p className="text-center text-sm text-muted-foreground">{registration ? t("login.haveAccount") : t("login.noAccount")}</p>
      <Link className={buttonVariants({ variant: "outline", className: "w-full h-11" })} href={(registration ? "/login" : "/register") + suffix}>{registration ? t("login.submit") : t("login.createAccount")}</Link>
    </div>
  </div>;
}

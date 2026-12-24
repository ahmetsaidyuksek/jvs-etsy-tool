"use client";

import Link from "@/components/ui/navigation-link";
import { usePendingFeedback } from "@/lib/ux/pending";
import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import { loginAction, registerAction } from "./actions";

export function LoginForm({ registration, registrationOpen, googleConfigured }: { registration: boolean; registrationOpen: boolean; googleConfigured: boolean }) {
  const [state, action, pending] = useActionState(registration ? registerAction : loginAction, undefined);
  usePendingFeedback(pending);
  const [show, setShow] = useState(false);
  const t = useT();
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  const googleError = params.get("google");
  const error = googleError === "not-linked" ? t("login.googleNotLinked") : googleError ? t("login.googleFailed") : null;

  if (registration && !registrationOpen) return <div className="space-y-4">
    <p role="status" className="text-sm text-muted-foreground">{t("login.registrationClosed")}</p>
    <Link href="/login" className={buttonVariants({ variant: "outline", className: "w-full" })}>{t("login.submit")}</Link>
  </div>;

  return <div className="space-y-4">
    {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {googleConfigured && <>
      <a className={buttonVariants({ variant: "outline", className: "w-full h-11" })} href={"/api/auth/google/start?next=" + encodeURIComponent(next)}>
        <span className="font-bold text-base leading-none" aria-hidden="true">G</span> {registration ? t("login.googleRegister") : t("login.google")}
      </a>
      <div className="flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />{t("login.or")}<span className="h-px flex-1 bg-border" /></div>
    </>}
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      {registration && <div className="space-y-2"><Label htmlFor="name">{t("login.fullName")}</Label>
        <Input id="name" name="name" autoComplete="name" maxLength={80} className="h-11" required /></div>}
      <div className="space-y-2"><Label htmlFor="email">{t("login.email")}</Label>
        <Input id="email" name="email" type="email" autoComplete="username" maxLength={254} className="h-11" required /></div>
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
      {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" className="w-full h-11" busy={pending} disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        {registration ? t("login.createAccount") : t("login.submit")}
      </Button>
    </form>
    <div className="space-y-2 border-t pt-4">
      <p className="text-center text-sm text-muted-foreground">{registration ? t("login.haveAccount") : t("login.noAccount")}</p>
      <Link className={buttonVariants({ variant: "outline", className: "w-full h-11" })} href={registration ? "/login" : "/register"}>{registration ? t("login.submit") : t("login.createAccount")}</Link>
    </div>
  </div>;
}

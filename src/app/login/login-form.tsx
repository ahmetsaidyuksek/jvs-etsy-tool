"use client";

import { usePendingFeedback } from "@/lib/ux/pending";
import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import { loginAction, setupAction } from "./actions";

export function LoginForm({ setup, googleConfigured }: { setup: boolean; googleConfigured: boolean }) {
  const [state, action, pending] = useActionState(setup ? setupAction : loginAction, undefined);
  usePendingFeedback(pending);
  const [show, setShow] = useState(false);
  const t = useT();
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  const googleError = params.get("google");
  const error = googleError === "not-linked" ? t("login.googleNotLinked") : googleError ? t("login.googleFailed") : null;

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      <form action={action} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <div className="space-y-2">
          <Label htmlFor="email">{t("login.email")}</Label>
          <Input id="email" name="email" type="email" autoComplete="username" maxLength={254} required autoFocus />
        </div>
        {setup && <div className="space-y-2">
          <Label htmlFor="bootstrap">{t("login.bootstrapPassword")}</Label>
          <Input id="bootstrap" name="bootstrap" type="password" autoComplete="off" maxLength={1024} required />
        </div>}
        <div className="space-y-2">
          <Label htmlFor="password">{setup ? t("login.newPassword") : t("login.password")}</Label>
          <div className="relative">
            <Input id="password" name="password" type={show ? "text" : "password"} autoComplete={setup ? "new-password" : "current-password"}
              required minLength={setup ? 15 : undefined} maxLength={setup ? 128 : 1024} className="pr-10" aria-invalid={state?.error ? true : undefined} />
            <Button type="button" variant="ghost" size="icon-sm" className="absolute top-0.5 right-0.5"
              aria-label={show ? t("login.hidePassword") : t("login.showPassword")} onClick={() => setShow(v => !v)}>
              {show ? <EyeOff /> : <Eye />}
            </Button>
          </div>
          {setup && <p className="text-xs text-muted-foreground">{t("login.passwordRules")}</p>}
        </div>
        {setup && <div className="space-y-2">
          <Label htmlFor="confirmation">{t("login.confirmPassword")}</Label>
          <Input id="confirmation" name="confirmation" type={show ? "text" : "password"} autoComplete="new-password" minLength={15} maxLength={128} required />
        </div>}
        {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
        <Button type="submit" className="w-full" busy={pending} disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {setup ? t("login.createAccount") : t("login.submit")}
        </Button>
      </form>
      {!setup && googleConfigured && <div className="space-y-3 border-t pt-4">
        <a className={buttonVariants({ variant: "outline", className: "w-full" })} href={"/api/auth/google/start?next=" + encodeURIComponent(next)}>
          {t("login.google")}
        </a>
      </div>}
    </div>
  );
}

"use client";
import { useActionState } from "react";
import { useT } from "@/lib/i18n/client";
import { usePendingFeedback } from "@/lib/ux/pending";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changePasswordAction } from "./actions";

export function AccountPasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(changePasswordAction, undefined);
  usePendingFeedback(pending);
  return <form action={action} className="max-w-sm space-y-4">
    {hasPassword && <div className="space-y-2"><Label htmlFor="current">{t("authAccount.currentPassword")}</Label><Input id="current" name="current" type="password" autoComplete="current-password" maxLength={1024} required /></div>}
    <div className="space-y-2"><Label htmlFor="new-password">{t("login.newPassword")}</Label><Input id="new-password" name="password" type="password" autoComplete="new-password" minLength={15} maxLength={128} required /><p className="text-xs text-muted-foreground">{t("login.passwordRules")}</p></div>
    <div className="space-y-2"><Label htmlFor="confirm-password">{t("login.confirmPassword")}</Label><Input id="confirm-password" name="confirmation" type="password" autoComplete="new-password" minLength={15} maxLength={128} required /></div>
    {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    <Button type="submit" busy={pending}>{hasPassword ? t("authAccount.changePassword") : t("authAccount.setPassword")}</Button>
  </form>;
}

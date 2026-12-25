"use client";

import { useActionState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocale, useT } from "@/lib/i18n/client";
import { authStages } from "@/lib/i18n/dictionaries/auth-stages";
import { challengeAction } from "./actions";

type Stage = "email" | "setup" | "login" | "recovery" | "backup";

export function ChallengeForm({ stage, children, revision }: { stage: Stage; children: ReactNode; revision:string }) {
  const t = useT();
  const labels = authStages[useLocale()];
  const [state, submit, pending] = useActionState(challengeAction, undefined);
  const emailCode = stage === "email" || stage === "recovery";
  return <div className="space-y-4">
    {emailCode && <form action={submit}>
      <input type="hidden" name="revision" value={revision}/>
      <Button type="submit" name="intent" value="send" variant="outline" disabled={pending} className="w-full h-11">
        {state && !state.error ? t("login.resendCode") : t("login.sendCode")}
      </Button>
    </form>}
    {state && <p role={state.error ? "alert" : "status"} className={state.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{state.message}</p>}
    <form action={submit} className="space-y-4">
      <input type="hidden" name="revision" value={revision}/>
      {children}
      {stage === "setup" && <label className="flex gap-2 items-start text-sm">
        <input name="saved" value="yes" type="checkbox" required className="mt-1" />
        {t("login.mfaSaved")}
      </label>}
      {stage === "backup" ? <div className="space-y-2">
        <Label htmlFor="backup">{t("login.mfaBackup")}</Label>
        <Input id="backup" name="backup" maxLength={23} autoComplete="off" required placeholder="xxxxx-xxxxx-xxxxx-xxxxx" />
      </div> : <div className="space-y-2">
        <Label htmlFor="code">{t(emailCode ? "login.verificationCode" : "login.mfaCode")}</Label>
        <Input id="code" name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}"
          maxLength={6} required className="h-11 tracking-[0.25em]" />
      </div>}
      <Button type="submit" name="intent" value={stage === "recovery" ? "confirm-recovery" : stage === "backup" ? "recover" : "confirm"}
        className="w-full h-11" busy={pending} disabled={pending}>
        {stage === "backup" ? labels.newApp : t(emailCode ? "login.verifyEmail" : "login.mfaContinue")}
      </Button>
    </form>
    {stage === "login" && <Link href="/authenticate?recovery=1" className="block text-center text-primary text-sm hover:underline">{labels.lost}</Link>}
    {(stage === "recovery" || stage === "backup") && <Link href="/authenticate" className="block text-center text-primary text-sm hover:underline">{labels.back}</Link>}
  </div>;
}

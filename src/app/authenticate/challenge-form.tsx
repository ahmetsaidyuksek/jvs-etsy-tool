"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import { challengeAction } from "./actions";

export function ChallengeForm({ stage, children, revision }: { stage: "email" | "setup" | "login"; children: ReactNode; revision:string }) {
  const t = useT();
  const [state, submit, pending] = useActionState(challengeAction, undefined);
  return <div className="space-y-4">
    {stage === "email" && <form action={submit}>
      <input type="hidden" name="revision" value={revision}/>
      <Button type="submit" name="intent" value="send" variant="outline" disabled={pending} className="w-full h-11">
        {t("login.sendCode")}
      </Button>
    </form>}
    <form action={submit} className="space-y-4">
      <input type="hidden" name="revision" value={revision}/>
      {children}
      {stage === "setup" && <label className="flex gap-2 items-start text-sm">
        <input name="saved" value="yes" type="checkbox" required className="mt-1" />
        {t("login.mfaSaved")}
      </label>}
      <div className="space-y-2">
        <Label htmlFor="code">{t(stage === "email" ? "login.verificationCode" : "login.mfaCode")}</Label>
        <Input id="code" name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}"
          maxLength={6} required className="h-11 tracking-[0.25em]" />
      </div>
      <Button type="submit" className="w-full h-11" busy={pending} disabled={pending}>
        {t(stage === "email" ? "login.verifyEmail" : "login.mfaContinue")}
      </Button>
      {stage === "login" && <details>
        <summary className="text-sm font-medium cursor-pointer">{t("login.mfaReplace")}</summary>
        <p className="my-3 text-sm text-muted-foreground">{t("login.mfaRotateHint")}</p>
        <Button type="submit" variant="outline" name="intent" value="replace" disabled={pending} className="w-full">
          {t("login.mfaReplace")}
        </Button>
      </details>}
    </form>
    {stage === "login" && <details>
      <summary className="text-sm font-medium cursor-pointer">{t("login.mfaRecovery")}</summary>
      <form action={submit} className="space-y-3 mt-3">
        <input type="hidden" name="revision" value={revision}/>
        <p className="text-sm text-muted-foreground">{t("login.mfaRecoverHint")}</p>
        <Label htmlFor="backup">{t("login.mfaBackup")}</Label>
        <Input id="backup" name="backup" maxLength={23} autoComplete="off" required placeholder="xxxxx-xxxxx-xxxxx-xxxxx" />
        <Button type="submit" variant="outline" name="intent" value="recover" disabled={pending} className="w-full">
          {t("login.mfaReplace")}
        </Button>
      </form>
    </details>}
    {state && <p role={state.error ? "alert" : "status"} className={state.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{state.message}</p>}
  </div>;
}

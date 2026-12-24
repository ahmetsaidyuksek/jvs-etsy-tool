"use client";
import { useT } from "@/lib/i18n/client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { backupNowAction } from "../actions";

export function BackupNowButton() {
  const t = useT();
  const [state, action, pending] = useActionState(backupNowAction, undefined);
  return (
    <form action={action} className="space-y-2">
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        {t("admin.backUpNow")}
      </Button>
      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state?.ok && <p className="text-sm text-muted-foreground">{state.ok}</p>}
    </form>
  );
}

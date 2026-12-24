"use client";
import { useT } from "@/lib/i18n/client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminLoginAction } from "../actions";

export function AdminLoginForm() {
  const t = useT();
  const [state, action, pending] = useActionState(adminLoginAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="password">{t("admin.password")}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="off"
          autoFocus
          required
          aria-invalid={state?.error ? true : undefined}
        />
        {state?.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        {t("admin.login")}
      </Button>
    </form>
  );
}

"use client";

import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/app/login/actions";
import { useT } from "@/lib/i18n/client";

export function LogoutButton() {
  const t = useT();
  return (
    <form action={logoutAction}>
      <Button type="submit" variant="ghost" size="sm" aria-label={t("header.logout")}>
        <LogOut />
        <span className="hidden sm:inline">{t("header.logout")}</span>
      </Button>
    </form>
  );
}

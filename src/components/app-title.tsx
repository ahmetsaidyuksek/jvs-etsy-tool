"use client";

import Link from "@/components/ui/navigation-link";

import { useT } from "@/lib/i18n/client";

export function AppTitle() {
  const t = useT();
  // Masaustunde kenar menude ad zaten var; baslik yalnizca mobilde
  return (
    <h2 className="text-base font-semibold md:hidden">
      <Link href="/">{t("app.title")}</Link>
    </h2>
  );
}

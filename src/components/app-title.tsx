"use client";

import { useT } from "@/lib/i18n/client";

export function AppTitle() {
  const t = useT();
  // Masaustunde kenar menude ad zaten var; baslik yalnizca mobilde
  return <h2 className="text-base font-semibold md:hidden">{t("app.title")}</h2>;
}

"use client";

import { useT } from "@/lib/i18n/client";

export function AppTitle() {
  const t = useT();
  return <h2 className="text-base font-semibold">{t("app.title")}</h2>;
}

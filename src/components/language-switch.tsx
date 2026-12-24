"use client";

import { useId } from "react";
import { Globe } from "lucide-react";
import { useLocale, useT, changeLocale } from "@/lib/i18n/client";
import { isLocale } from "@/lib/i18n/config";

export function LanguageSwitch({ compact = false }: { compact?: boolean }) {
  const id = useId();
  const locale = useLocale();
  const t = useT();
  return <label htmlFor={id} className="inline-flex items-center gap-2 text-sm">

    <span className={compact ? "sr-only" : "font-medium"}>{t("header.language")}</span>
    <span className="relative inline-flex items-center">
      <Globe aria-hidden="true" className="pointer-events-none absolute left-2 size-4 text-muted-foreground" />
      <select id={id} aria-label={t("header.language")} data-testid={compact ? "language-select-compact" : "language-select"} value={locale}
      onChange={(e) => { if (isLocale(e.target.value) && e.target.value !== locale) changeLocale(e.target.value); }}
      className="h-8 rounded-md border bg-background pl-8 pr-2 text-sm text-foreground">
      <option value="en">{compact ? "EN" : "English"}</option>
      <option value="tr">{compact ? "TR" : "Türkçe"}</option>
      </select>
    </span>
  </label>;
}

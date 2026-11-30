"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import type { Locale } from "./config";
import { tr } from "./dictionaries/tr";
import { createT, type TFunction } from "./translate";
import type { Dictionary } from "./types";

type I18nValue = { locale: Locale; t: TFunction };

const I18nContext = createContext<I18nValue | null>(null);

/**
 * Turkce sozluk istemci paketinde (onbellekte); Turkce kullanirken sunucudan sozluk GELMEZ. EN/DE secildiginde o dilin
 * sozlugu sunucudan gelir (eksik anahtar Turkceye duser). Boylece paket tek dil tasir ve sayfa gecisleri hafif kalir.
 */
export function I18nProvider({ locale, dict, children }: { locale: Locale; dict?: Dictionary; children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, t: createT(dict ?? (tr as unknown as Dictionary), tr as unknown as Dictionary) }), [locale, dict]);
  // Kok layout statik <html lang="tr"> uretir (cerez okumak orada dinamik olurdu); gercek dili burada yansitiriz.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useT(): TFunction {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useT, I18nProvider disinda kullanildi");
  return ctx.t;
}

export function useLocale(): Locale {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useLocale, I18nProvider disinda kullanildi");
  return ctx.locale;
}

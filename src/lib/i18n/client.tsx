"use client";

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { DEFAULT_LOCALE, LOCALE_COOKIE, type Locale } from "./config";
import { DICTIONARIES } from "./dictionaries";
import { DEFAULT_T } from "./default-t";
import { createT, type TFunction } from "./translate";

const LocaleContext = createContext<{ locale: Locale; t: TFunction }>({ locale: DEFAULT_LOCALE, t: DEFAULT_T });
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const context = useMemo(() => ({ locale, t: createT(DICTIONARIES[locale]) }), [locale]);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  return <LocaleContext.Provider value={context}>{children}</LocaleContext.Provider>;
}

export function useT() { return useContext(LocaleContext).t; }
export function useLocale() { return useContext(LocaleContext).locale; }

/** Cookie is intentionally readable by the browser: it stores only the UI language. */
export function changeLocale(locale: Locale) {
  if (typeof window === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  window.location.reload();
}

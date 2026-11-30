import "server-only";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, toLocale, type Locale } from "./config";
import { DICTIONARIES, getDictionary } from "./dictionaries";
import { createT, type TFunction } from "./translate";
import type { Dictionary } from "./types";

/**
 * Cerez okumak dinamiktir (cacheComponents): yalnizca <Suspense> icindeki sunucu bilesenlerinden cagirin.
 * Kok layout tum uygulamayi LocaleProvider ile Suspense icine alir.
 */
export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  return toLocale(store.get(LOCALE_COOKIE)?.value);
}

export async function getT(): Promise<{ t: TFunction; locale: Locale; dict: Dictionary }> {
  const locale = await getLocale();
  const dict = getDictionary(locale);
  return { t: createT(dict, DICTIONARIES.tr), locale, dict };
}

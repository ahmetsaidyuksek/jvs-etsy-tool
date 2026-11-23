export const LOCALES = ["tr", "en", "de"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "tr";
export const LOCALE_COOKIE = "lang";
/** Cerez omru: 1 yil */
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Bilinmeyen/eksik degerleri varsayilan dile cevirir. */
export function toLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** Intl bicim etiketleri (tarih/sayi). */
export const INTL_TAGS: Record<Locale, string> = { tr: "tr-TR", en: "en-US", de: "de-DE" };

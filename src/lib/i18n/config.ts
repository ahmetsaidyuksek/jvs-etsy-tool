export const LOCALES = ["en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const INTL_TAGS: Record<Locale, string> = { en: "en-US" };

// Ilan ceviri dilleri. SAF; "server-only" yok.
// Kaynak: Etsy Open API v3 OpenAPI (https://www.etsy.com/openapi/generated/oas/3.0.0.json, ListingTranslations semasi):
// Etsy'nin kabul ettigi diller: de, en-GB, en-IN, en-US, es, fr, it, ja, nl, pl, pt, ru, sv. Turkce ("tr") DESTEKLENMEZ.
// Uygulama yalnizca Almanca ve Turkce icin sablon tutar; Turkce sablonlari yerelde saklanabilir ama Etsy'ye gonderilmez.

/** Etsy'nin ilan cevirisi icin kabul ettigi diller (OpenAPI ListingTranslations). */
export const ETSY_TRANSLATION_LANGUAGES = ["de", "en-GB", "en-IN", "en-US", "es", "fr", "it", "ja", "nl", "pl", "pt", "ru", "sv"] as const;

/** Uygulamanin sundugu hedef diller (Ingilizce ana metin ayridir). */
export const TRANSLATION_TARGETS = ["de", "tr"] as const;
export type TranslationLanguage = (typeof TRANSLATION_TARGETS)[number];

export function isTranslationLanguage(v: unknown): v is TranslationLanguage {
  return typeof v === "string" && (TRANSLATION_TARGETS as readonly string[]).includes(v);
}

/** Etsy bu dili ilan cevirisi olarak kabul ediyor mu? */
export function isEtsySupportedLanguage(lang: string): boolean {
  return (ETSY_TRANSLATION_LANGUAGES as readonly string[]).includes(lang);
}

/** Hedef dillerden Etsy'ye gonderilebilenler. */
export function supportedTargets(): TranslationLanguage[] {
  return TRANSLATION_TARGETS.filter(isEtsySupportedLanguage);
}

export const TRANSLATION_SOURCES = ["profile", "manual"] as const;
export type TranslationSource = (typeof TRANSLATION_SOURCES)[number];

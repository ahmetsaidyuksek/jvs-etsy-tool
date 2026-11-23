// Etsy alan sinirlarinin TEK KAYNAGI. Saf ve istemci-guvenli ("server-only" icermez, I/O yok).
// Zod semalari, toplu duzenleme izgarasi, profil iceri aktarma ve UI ayni sabit/dogrulayicilari kullanir.
// Dogrulayicilar hata metni (string) doner; gecerliyse null. Son parametre `t` verilmezse Turkce metin doner.
import { DEFAULT_T, type TFunction } from "@/lib/i18n/default-t";

// --- Baslik ---------------------------------------------------------------------
export const TITLE_MAX = 140;
/** Aciklama en fazla karakter (uygulama siniri) */
export const DESCRIPTION_MAX = 13_000;
/** Etsy: harf, rakam, noktalama, matematik simgesi, bosluk ve ™©®; emoji yok. */
export const TITLE_ALLOWED_RE = /^[\p{L}\p{Nd}\p{P}\p{Sm}\p{Zs}™©®]+$/u;
/** Bu karakterlerin her biri baslikta en fazla bir kez gecebilir. */
export const TITLE_ONCE_CHARS = ["%", ":", "&", "+"] as const;

// --- Etiket / malzeme / stil ------------------------------------------------------
export const TAGS_MAX = 13;
export const TAG_MAX = 20;
export const TAG_ALLOWED_RE = /^[\p{L}\p{Nd}\p{Zs}\-'™©®]+$/u;
export const MATERIALS_MAX = 13;
export const MATERIAL_MAX = 45;
export const STYLES_MAX = 2;
export const STYLE_MAX = 45;
/** Harf, rakam ve bosluk. */
export const LETTERS_DIGITS_SPACES_RE = /^[\p{L}\p{Nd}\p{Zs}]+$/u;

// --- SKU, fiyat, adet -----------------------------------------------------------
export const SKU_MAX = 32;
export const PRICE_MIN_USD = 0.2;
export const PRICE_MAX_USD = 50_000;
export const QUANTITY_MIN = 1;
export const QUANTITY_MAX = 999;

// --- Varyasyon --------------------------------------------------------------------
/**
 * Varyasyon ozellik adi ve secenek degerlerinin en fazla uzunlugu. GECICI: canli Etsy testi bu
 * degeri dogrulayacak; degisirse yalnizca bu sabit guncellenir.
 */
export const VARIATION_VALUE_MAX = 20;
export const VARIATION_OPTIONS_MAX = 70;
/** Bir ilanda en fazla 400 urun (varyasyon carpimi). 3 varyasyonlu ilanda fiyat/adet/SKU tum ozelliklere bagli degilse 2500 (bkz. variations/limits.ts). */
export const MAX_PRODUCTS = 400;
export const MAX_PRODUCTS_THREE_VARIATIONS = 2500;
/** Bir ilanda en fazla 3 varyasyon ozelligi (Etsy ucuncu varyasyon destegi). */
export const MAX_VARIATION_PROPERTIES = 3;

// --- Bolum ------------------------------------------------------------------------
export const SECTION_TITLE_MAX = 24;

// --- Kisisellestirme ----------------------------------------------------------------
export const QUESTION_TEXT_MAX = 45;
export const INSTRUCTIONS_MAX = 120;
export const DROPDOWN_OPTIONS_MAX = 30;
export const DROPDOWN_LABEL_MAX = 20;
export const TEXT_CHARS_MAX = 1024;
export const QUESTIONS_MAX = 5;

// --- Tasarim / gorsel / video -----------------------------------------------------------
/** "Design" acilir listesi 30 secenegi asamaz. */
export const MAX_DESIGNS_PER_SKU = 30;
export const IMAGES_MAX = 20;
export const ALT_TEXT_MAX = 250;
export const VIDEO_MIN_SEC = 5;
export const VIDEO_MAX_SEC = 15;
export const VIDEO_MAX_BYTES = 100 * 1024 * 1024;
export const VIDEO_MIME_TYPES = ["video/mp4", "video/quicktime"] as const;
/** Mockup ciktisinin uzun kenar ust siniri (px). */
export const MOCKUP_OUTPUT_MAX_SIDE = 3000;

// --- Ortak yardimcilar ------------------------------------------------------------------

export function charCount(s: string): number {
  return Array.from(s).length;
}

/** Hata yoksa null, varsa ilk hata. */
function first(...errors: (string | null)[]): string | null {
  return errors.find((e) => e != null) ?? null;
}

export function usdToCents(usd: number): number {
  return Math.round(usd * 100);
}

// --- Baslik ---------------------------------------------------------------------------

export function validateTitle(raw: string, t: TFunction = DEFAULT_T): string | null {
  const s = raw.trim();
  if (!s) return t("lim.titleRequired");
  const n = charCount(s);
  if (n > TITLE_MAX) return t("lim.titleMax", { max: TITLE_MAX, n });
  if (!TITLE_ALLOWED_RE.test(s)) {
    const bad = Array.from(s).find((ch) => !TITLE_ALLOWED_RE.test(ch));
    return bad ? t("lim.titleBadCharNamed", { bad }) : t("lim.titleBadChar");
  }
  for (const ch of TITLE_ONCE_CHARS) {
    if (s.split(ch).length - 1 > 1) return t("lim.titleOnce", { ch });
  }
  return null;
}

/** Aciklama (sablon cozulmus hali): bos olamaz, en fazla DESCRIPTION_MAX karakter. */
export function validateDescription(raw: string, t: TFunction = DEFAULT_T): string | null {
  const s = raw.trim();
  if (!s) return t("lim.descRequired");
  const n = charCount(s);
  if (n > DESCRIPTION_MAX) return t("lim.descMax", { max: DESCRIPTION_MAX, n });
  return null;
}

// --- Etiket ---------------------------------------------------------------------------

export function normalizeTag(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Tek etiket (normalize edilmis ya da ham). */
export function validateTag(raw: string, t: TFunction = DEFAULT_T): string | null {
  const s = normalizeTag(raw);
  if (!s) return t("lim.tagEmpty");
  if (charCount(s) > TAG_MAX) return t("lim.tagMax", { max: TAG_MAX, tag: s });
  if (!TAG_ALLOWED_RE.test(s)) return t("lim.tagChars", { tag: s });
  return null;
}

export function validateTags(raw: readonly string[], t: TFunction = DEFAULT_T): string | null {
  const tags = raw.map(normalizeTag);
  if (tags.length > TAGS_MAX) return t("lim.tagsMax", { max: TAGS_MAX, n: tags.length });
  for (const tag of tags) {
    const e = validateTag(tag, t);
    if (e) return e;
  }
  if (new Set(tags).size !== tags.length) return t("lim.tagsUnique");
  return null;
}

// --- Malzeme / stil ----------------------------------------------------------------------

function validateLettersDigitsSpaces(raw: string, label: string, max: number, t: TFunction, hint?: (s: string) => string | null): string | null {
  const s = raw.trim();
  if (!s) return t("lim.lettersEmpty", { label });
  if (charCount(s) > max) return t("lim.lettersMax", { label, max, v: s });
  if (!LETTERS_DIGITS_SPACES_RE.test(s)) {
    return hint?.(s) ?? t("lim.lettersChars", { label, v: s });
  }
  return null;
}

export function validateMaterial(raw: string, t: TFunction = DEFAULT_T): string | null {
  const label = t("lim.label.material");
  return validateLettersDigitsSpaces(raw, label, MATERIAL_MAX, t, (s) => {
    const suggestion = s
      .replace(/[^\p{L}\p{Nd}\p{Zs}]+/gu, " ")
      .replace(/\b\d+\s*/gu, "")
      .replace(/\s+/g, " ")
      .trim();
    return suggestion ? t("lim.materialSuggest", { label, v: s, s: suggestion }) : t("lim.lettersChars", { label, v: s });
  });
}

export function validateMaterials(raw: readonly string[], t: TFunction = DEFAULT_T): string | null {
  if (raw.length > MATERIALS_MAX) return t("lim.materialsMax", { max: MATERIALS_MAX, n: raw.length });
  for (const m of raw) {
    const e = validateMaterial(m, t);
    if (e) return e;
  }
  return null;
}

export function validateStyle(raw: string, t: TFunction = DEFAULT_T): string | null {
  return validateLettersDigitsSpaces(raw, t("lim.label.style"), STYLE_MAX, t);
}

export function validateStyles(raw: readonly string[], t: TFunction = DEFAULT_T): string | null {
  if (raw.length > STYLES_MAX) return t("lim.stylesMax", { max: STYLES_MAX, n: raw.length });
  for (const s of raw) {
    const e = validateStyle(s, t);
    if (e) return e;
  }
  return null;
}

// --- SKU, fiyat, adet ------------------------------------------------------------------------

export function validateSku(raw: string, t: TFunction = DEFAULT_T): string | null {
  const s = raw.trim();
  if (!s) return t("lim.skuRequired");
  if (charCount(s) > SKU_MAX) return t("lim.skuMax", { max: SKU_MAX, n: charCount(s) });
  return null;
}

/** Fiyat DOLAR cinsinden. `label` ornegin "Fiyat" / "Hücre fiyatı" (verilmezse cevrilmis "Fiyat"). */
export function validatePriceUsd(price: number | null | undefined, label?: string, t: TFunction = DEFAULT_T): string | null {
  const lb = label ?? t("lim.label.price");
  if (price == null || !Number.isFinite(price)) return t("lim.priceNumber", { label: lb });
  // Sent hassasiyetinde karsilastir (kayan nokta hatalarina karsi)
  const cents = usdToCents(price);
  if (cents < usdToCents(PRICE_MIN_USD)) return t("lim.priceMin", { label: lb, min: PRICE_MIN_USD.toFixed(2) });
  if (cents > usdToCents(PRICE_MAX_USD)) return t("lim.priceMax", { label: lb, max: PRICE_MAX_USD.toLocaleString("en-US") });
  return null;
}

export function validatePriceCents(cents: number | null | undefined, label?: string, t: TFunction = DEFAULT_T): string | null {
  return validatePriceUsd(cents == null ? null : cents / 100, label, t);
}

export function validateQuantity(q: number | null | undefined, label?: string, t: TFunction = DEFAULT_T): string | null {
  const lb = label ?? t("lim.label.qty");
  if (q == null || !Number.isFinite(q) || !Number.isInteger(q)) return t("lim.qtyInt", { label: lb });
  if (q < QUANTITY_MIN || q > QUANTITY_MAX) return t("lim.qtyRange", { label: lb, min: QUANTITY_MIN, max: QUANTITY_MAX });
  return null;
}

// --- Varyasyon -----------------------------------------------------------------------------------

/** Varyasyon ozellik adi ya da secenek degeri. */
export function validateVariationValue(raw: string, label?: string, t: TFunction = DEFAULT_T): string | null {
  const lb = label ?? t("lim.label.varValue");
  const s = raw.trim();
  if (!s) return t("lim.varEmpty", { label: lb });
  if (charCount(s) > VARIATION_VALUE_MAX) return t("lim.varMax", { label: lb, max: VARIATION_VALUE_MAX, v: s });
  if (/[()]/.test(s)) return t("lim.varParens", { label: lb, v: s });
  return null;
}

export function validateVariationOptions(values: readonly string[], label?: string, t: TFunction = DEFAULT_T): string | null {
  if (values.length > VARIATION_OPTIONS_MAX) return t("lim.varOptionsMax", { max: VARIATION_OPTIONS_MAX, n: values.length });
  for (const v of values) {
    const e = validateVariationValue(v, label, t);
    if (e) return e;
  }
  return null;
}

export function validateProductCount(count: number, cap: number = MAX_PRODUCTS, t: TFunction = DEFAULT_T): string | null {
  return count > cap ? t("lim.productCount", { cap, n: count }) : null;
}

// --- Bolum ---------------------------------------------------------------------------------------

export function validateSectionTitle(raw: string, t: TFunction = DEFAULT_T): string | null {
  const s = raw.trim();
  if (!s) return t("lim.sectionEmpty");
  if (charCount(s) > SECTION_TITLE_MAX) return t("lim.sectionMax", { max: SECTION_TITLE_MAX });
  return null;
}

// --- Kisisellestirme ---------------------------------------------------------------------------------

/** 3 veya daha fazla buyuk harfle baslayan kelime sayisi (ornegin "NAME", "ABCd"). */
export function countShoutingWords(text: string): number {
  return text.split(/\s+/).filter((w) => /^[^\p{L}\p{Nd}]*\p{Lu}{3,}/u.test(w)).length;
}

function validatePersonalizationText(raw: string, label: string, min: number, max: number, t: TFunction): string | null {
  const s = raw.trim();
  if (s.length < min) return t("lim.persEmpty", { label });
  if (s.length === 0) return null;
  if (charCount(s) > max) return t("lim.persMax", { label, max, n: charCount(s) });
  if (!/^[\p{L}\p{Nd}]/u.test(s)) return t("lim.persStart", { label });
  if (countShoutingWords(s) > 1) return t("lim.persShout", { label });
  return null;
}

export function validateQuestionText(raw: string, t: TFunction = DEFAULT_T): string | null {
  return validatePersonalizationText(raw, t("lim.label.question"), 1, QUESTION_TEXT_MAX, t);
}

/** Yonerge istege baglidir; bos gecerlidir. */
export function validateInstructions(raw: string, t: TFunction = DEFAULT_T): string | null {
  return validatePersonalizationText(raw, t("lim.label.instructions"), 0, INSTRUCTIONS_MAX, t);
}

export function validateDropdownLabel(raw: string, t: TFunction = DEFAULT_T): string | null {
  const s = raw.trim();
  if (!s) return t("lim.dropdownEmpty");
  if (charCount(s) > DROPDOWN_LABEL_MAX) return t("lim.dropdownLabelMax", { max: DROPDOWN_LABEL_MAX, v: s });
  return null;
}

export function validateDropdownOptions(labels: readonly string[], t: TFunction = DEFAULT_T): string | null {
  if (labels.length < 1) return t("lim.dropdownMin");
  if (labels.length > DROPDOWN_OPTIONS_MAX) return t("lim.dropdownMax", { max: DROPDOWN_OPTIONS_MAX, n: labels.length });
  for (const l of labels) {
    const e = validateDropdownLabel(l, t);
    if (e) return e;
  }
  if (new Set(labels.map((l) => l.trim().toLowerCase())).size !== labels.length) return t("lim.dropdownUnique");
  return null;
}

export function validateTextCharLimit(n: number | null | undefined, t: TFunction = DEFAULT_T): string | null {
  if (n == null || !Number.isFinite(n) || !Number.isInteger(n)) return t("lim.charLimitInt");
  if (n < 1 || n > TEXT_CHARS_MAX) return t("lim.charLimitRange", { max: TEXT_CHARS_MAX });
  return null;
}

// --- Gorsel / video / kategori -------------------------------------------------------------------------

export function validateAltText(raw: string, t: TFunction = DEFAULT_T): string | null {
  return charCount(raw.trim()) > ALT_TEXT_MAX ? t("lim.altMax", { max: ALT_TEXT_MAX }) : null;
}

/** Kategori ozelligi degeri: parantez yok. */
export function validateAttributeValue(raw: string, t: TFunction = DEFAULT_T): string | null {
  return /[()]/.test(raw) ? t("lim.attrParens", { v: raw.trim() }) : null;
}

export function isVideoDurationOk(sec: number | null | undefined): boolean {
  return typeof sec === "number" && Number.isFinite(sec) && sec >= VIDEO_MIN_SEC && sec <= VIDEO_MAX_SEC;
}

export function validateVideo(input: { mimeType: string; size: number; durationSec?: number | null }, t: TFunction = DEFAULT_T): string | null {
  return first(
    (VIDEO_MIME_TYPES as readonly string[]).includes(input.mimeType) ? null : t("lim.videoType"),
    input.size > VIDEO_MAX_BYTES ? t("lim.videoSize") : null,
    isVideoDurationOk(input.durationSec) ? null : t("lim.videoDuration", { min: VIDEO_MIN_SEC, max: VIDEO_MAX_SEC }),
  );
}

// --- Zod icin yardimci -------------------------------------------------------------------------------------

/** zod refine/superRefine icin: dogrulayici hatasini mesaj olarak ekler. */
export function check(error: string | null, add: (message: string) => void): void {
  if (error) add(error);
}

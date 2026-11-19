// Etsy alan sinirlarinin TEK KAYNAGI. Saf ve istemci-guvenli ("server-only" icermez, I/O yok).
// Zod semalari, toplu duzenleme izgarasi, profil iceri aktarma ve UI ayni sabit/dogrulayicilari kullanir.
// Dogrulayicilar Turkce hata metni (string) doner; gecerliyse null.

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

export function validateTitle(raw: string): string | null {
  const t = raw.trim();
  if (!t) return "Başlık gerekli";
  const n = charCount(t);
  if (n > TITLE_MAX) return `Başlık en fazla ${TITLE_MAX} karakter olabilir (şu an ${n})`;
  if (!TITLE_ALLOWED_RE.test(t)) {
    const bad = Array.from(t).find((ch) => !TITLE_ALLOWED_RE.test(ch));
    return `Başlıkta desteklenmeyen karakter var${bad ? `: "${bad}"` : ""} (emoji ve özel simgeler kullanılamaz; harf, rakam, noktalama ve ™ © ® kullanın)`;
  }
  for (const ch of TITLE_ONCE_CHARS) {
    if (t.split(ch).length - 1 > 1) return `Başlıkta "${ch}" karakteri en fazla bir kez kullanılabilir`;
  }
  return null;
}

/** Aciklama (sablon cozulmus hali): bos olamaz, en fazla DESCRIPTION_MAX karakter. */
export function validateDescription(raw: string): string | null {
  const t = raw.trim();
  if (!t) return "Açıklama boş olamaz";
  const n = charCount(t);
  if (n > DESCRIPTION_MAX) return `Açıklama en fazla ${DESCRIPTION_MAX} karakter olabilir (şu an ${n})`;
  return null;
}

// --- Etiket ---------------------------------------------------------------------------

export function normalizeTag(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Tek etiket (normalize edilmis ya da ham). */
export function validateTag(raw: string): string | null {
  const t = normalizeTag(raw);
  if (!t) return "Etiket boş olamaz";
  if (charCount(t) > TAG_MAX) return `Etiket en fazla ${TAG_MAX} karakter olabilir: "${t}"`;
  if (!TAG_ALLOWED_RE.test(t)) {
    return `Etiket yalnızca harf, rakam, boşluk, tire (-), kesme işareti (') ve ™ © ® içerebilir: "${t}"`;
  }
  return null;
}

export function validateTags(raw: readonly string[]): string | null {
  const tags = raw.map(normalizeTag);
  if (tags.length > TAGS_MAX) return `En fazla ${TAGS_MAX} etiket eklenebilir (şu an ${tags.length})`;
  for (const t of tags) {
    const e = validateTag(t);
    if (e) return e;
  }
  if (new Set(tags).size !== tags.length) return "Etiketler benzersiz olmalı";
  return null;
}

// --- Malzeme / stil ----------------------------------------------------------------------

function validateLettersDigitsSpaces(raw: string, label: string, max: number, hint?: (t: string) => string | null): string | null {
  const t = raw.trim();
  if (!t) return `${label} boş olamaz`;
  if (charCount(t) > max) return `${label} en fazla ${max} karakter olabilir: "${t}"`;
  if (!LETTERS_DIGITS_SPACES_RE.test(t)) {
    return hint?.(t) ?? `${label} yalnızca harf, rakam ve boşluk içerebilir: "${t}"`;
  }
  return null;
}

export function validateMaterial(raw: string): string | null {
  return validateLettersDigitsSpaces(raw, "Malzeme", MATERIAL_MAX, (t) => {
    const suggestion = t
      .replace(/[^\p{L}\p{Nd}\p{Zs}]+/gu, " ")
      .replace(/\b\d+\s*/gu, "")
      .replace(/\s+/g, " ")
      .trim();
    return `Malzeme yalnızca harf, rakam ve boşluk içerebilir: "${t}"${suggestion ? `. Bunun yerine "${suggestion}" yazın` : ""}`;
  });
}

export function validateMaterials(raw: readonly string[]): string | null {
  if (raw.length > MATERIALS_MAX) return `En fazla ${MATERIALS_MAX} malzeme eklenebilir (şu an ${raw.length})`;
  for (const m of raw) {
    const e = validateMaterial(m);
    if (e) return e;
  }
  return null;
}

export function validateStyle(raw: string): string | null {
  return validateLettersDigitsSpaces(raw, "Stil", STYLE_MAX);
}

export function validateStyles(raw: readonly string[]): string | null {
  if (raw.length > STYLES_MAX) return `En fazla ${STYLES_MAX} stil eklenebilir (şu an ${raw.length})`;
  for (const s of raw) {
    const e = validateStyle(s);
    if (e) return e;
  }
  return null;
}

// --- SKU, fiyat, adet ------------------------------------------------------------------------

export function validateSku(raw: string): string | null {
  const t = raw.trim();
  if (!t) return "SKU gerekli";
  if (charCount(t) > SKU_MAX) return `SKU en fazla ${SKU_MAX} karakter olabilir (şu an ${charCount(t)})`;
  return null;
}

/** Fiyat DOLAR cinsinden. `label` ornegin "Fiyat" / "Hücre fiyatı". */
export function validatePriceUsd(price: number | null | undefined, label = "Fiyat"): string | null {
  if (price == null || !Number.isFinite(price)) return `${label} geçerli bir sayı olmalı`;
  // Sent hassasiyetinde karsilastir (kayan nokta hatalarina karsi)
  const cents = usdToCents(price);
  if (cents < usdToCents(PRICE_MIN_USD)) return `${label} en az $${PRICE_MIN_USD.toFixed(2)} olmalı (Etsy)`;
  if (cents > usdToCents(PRICE_MAX_USD)) return `${label} en fazla $${PRICE_MAX_USD.toLocaleString("en-US")} olabilir (Etsy)`;
  return null;
}

export function validatePriceCents(cents: number | null | undefined, label = "Fiyat"): string | null {
  return validatePriceUsd(cents == null ? null : cents / 100, label);
}

export function validateQuantity(q: number | null | undefined, label = "Adet"): string | null {
  if (q == null || !Number.isFinite(q) || !Number.isInteger(q)) return `${label} tam sayı olmalı`;
  if (q < QUANTITY_MIN || q > QUANTITY_MAX) return `${label} ${QUANTITY_MIN} ile ${QUANTITY_MAX} arasında olmalı`;
  return null;
}

// --- Varyasyon -----------------------------------------------------------------------------------

/** Varyasyon ozellik adi ya da secenek degeri. */
export function validateVariationValue(raw: string, label = "Varyasyon değeri"): string | null {
  const t = raw.trim();
  if (!t) return `${label} boş olamaz`;
  if (charCount(t) > VARIATION_VALUE_MAX) return `${label} en fazla ${VARIATION_VALUE_MAX} karakter olabilir: "${t}"`;
  if (/[()]/.test(t)) return `${label} parantez ( ) içeremez: "${t}"`;
  return null;
}

export function validateVariationOptions(values: readonly string[], label = "Varyasyon değeri"): string | null {
  if (values.length > VARIATION_OPTIONS_MAX) {
    return `Bir varyasyonda en fazla ${VARIATION_OPTIONS_MAX} seçenek olabilir (şu an ${values.length})`;
  }
  for (const v of values) {
    const e = validateVariationValue(v, label);
    if (e) return e;
  }
  return null;
}

export function validateProductCount(count: number, cap: number = MAX_PRODUCTS): string | null {
  return count > cap ? `Toplam ürün sayısı en fazla ${cap} olabilir (şu an ${count})` : null;
}

// --- Bolum ---------------------------------------------------------------------------------------

export function validateSectionTitle(raw: string): string | null {
  const t = raw.trim();
  if (!t) return "Bölüm adı boş olamaz";
  if (charCount(t) > SECTION_TITLE_MAX) return `Bölüm adı en fazla ${SECTION_TITLE_MAX} karakter olabilir (Etsy sınırı)`;
  return null;
}

// --- Kisisellestirme ---------------------------------------------------------------------------------

/** 3 veya daha fazla buyuk harfle baslayan kelime sayisi (ornegin "NAME", "ABCd"). */
export function countShoutingWords(text: string): number {
  return text.split(/\s+/).filter((w) => /^[^\p{L}\p{Nd}]*\p{Lu}{3,}/u.test(w)).length;
}

function validatePersonalizationText(raw: string, label: string, min: number, max: number): string | null {
  const t = raw.trim();
  if (t.length < min) return `${label} boş olamaz`;
  if (t.length === 0) return null;
  if (charCount(t) > max) return `${label} en fazla ${max} karakter olabilir (şu an ${charCount(t)})`;
  if (!/^[\p{L}\p{Nd}]/u.test(t)) return `${label} bir harf veya rakamla başlamalı`;
  if (countShoutingWords(t) > 1) return `${label} en fazla bir kelimeyi BÜYÜK HARFLE (3+ büyük harf) başlatabilir`;
  return null;
}

export function validateQuestionText(raw: string): string | null {
  return validatePersonalizationText(raw, "Soru metni", 1, QUESTION_TEXT_MAX);
}

/** Yonerge istege baglidir; bos gecerlidir. */
export function validateInstructions(raw: string): string | null {
  return validatePersonalizationText(raw, "Yönerge", 0, INSTRUCTIONS_MAX);
}

export function validateDropdownLabel(raw: string): string | null {
  const t = raw.trim();
  if (!t) return "Seçenek boş olamaz";
  if (charCount(t) > DROPDOWN_LABEL_MAX) return `Seçenek etiketi en fazla ${DROPDOWN_LABEL_MAX} karakter olabilir: "${t}"`;
  return null;
}

export function validateDropdownOptions(labels: readonly string[]): string | null {
  if (labels.length < 1) return "Açılır listede en az 1 seçenek olmalı";
  if (labels.length > DROPDOWN_OPTIONS_MAX) return `Açılır listede en fazla ${DROPDOWN_OPTIONS_MAX} seçenek olabilir (şu an ${labels.length})`;
  for (const l of labels) {
    const e = validateDropdownLabel(l);
    if (e) return e;
  }
  if (new Set(labels.map((l) => l.trim().toLowerCase())).size !== labels.length) return "Seçenekler benzersiz olmalı";
  return null;
}

export function validateTextCharLimit(n: number | null | undefined): string | null {
  if (n == null || !Number.isFinite(n) || !Number.isInteger(n)) return "Karakter sınırı tam sayı olmalı";
  if (n < 1 || n > TEXT_CHARS_MAX) return `Karakter sınırı 1 ile ${TEXT_CHARS_MAX} arasında olmalı`;
  return null;
}

// --- Gorsel / video / kategori -------------------------------------------------------------------------

export function validateAltText(raw: string): string | null {
  return charCount(raw.trim()) > ALT_TEXT_MAX ? `Alt metin en fazla ${ALT_TEXT_MAX} karakter olabilir` : null;
}

/** Kategori ozelligi degeri: parantez yok. */
export function validateAttributeValue(raw: string): string | null {
  return /[()]/.test(raw) ? `Kategori özelliği değeri parantez ( ) içeremez: "${raw.trim()}"` : null;
}

export function isVideoDurationOk(sec: number | null | undefined): boolean {
  return typeof sec === "number" && Number.isFinite(sec) && sec >= VIDEO_MIN_SEC && sec <= VIDEO_MAX_SEC;
}

export function validateVideo(input: { mimeType: string; size: number; durationSec?: number | null }): string | null {
  return first(
    (VIDEO_MIME_TYPES as readonly string[]).includes(input.mimeType) ? null : "Video MP4 veya MOV olmalı.",
    input.size > VIDEO_MAX_BYTES ? "Video çok büyük (en fazla 100 MB)." : null,
    isVideoDurationOk(input.durationSec) ? null : `Video süresi ${VIDEO_MIN_SEC}–${VIDEO_MAX_SEC} saniye arasında olmalı (Etsy kuralı).`,
  );
}

// --- Zod icin yardimci -------------------------------------------------------------------------------------

/** zod refine/superRefine icin: dogrulayici hatasini mesaj olarak ekler. */
export function check(error: string | null, add: (message: string) => void): void {
  if (error) add(error);
}

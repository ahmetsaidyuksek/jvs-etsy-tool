// Etsy SKU uretici. Saf fonksiyonlar; "server-only" icermez, testlerde dogrudan kullanilabilir.
// Format: <PROFIL>-<TASARIM>-<HASH>, yalnizca [A-Z0-9-], en fazla 32 karakter (Etsy siniri).
import { createHash } from "node:crypto";

export const SKU_MAX_LENGTH = 32;
const PROFILE_CODE_MAX = 6;
const DESIGN_SLUG_MAX = 16;
const HASH_LENGTH = 4;

const TR_MAP: Record<string, string> = {
  ç: "c",
  Ç: "C",
  ğ: "g",
  Ğ: "G",
  ı: "i",
  İ: "I",
  ö: "o",
  Ö: "O",
  ş: "s",
  Ş: "S",
  ü: "u",
  Ü: "U",
};

/** Turkce harfleri ASCII karsiliklarina cevirir ve aksanlari kaldirir. */
export function asciiFold(text: string): string {
  let out = "";
  for (const ch of text) out += TR_MAP[ch] ?? ch;
  return out.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/**
 * Profil adindan kisa kod. Birden cok kelime -> bas harfler ("Comfort Colors Tişört" -> "CCT").
 * Tek kelime -> ilk 3 harf ("Hoodie" -> "HOO"). Bos kalirsa "P".
 */
export function profileCode(name: string): string {
  const words = asciiFold(name)
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);
  if (words.length === 0) return "P";
  const code = words.length >= 2 ? words.map((w) => w[0]).join("") : words[0].slice(0, 3);
  return code.slice(0, PROFILE_CODE_MAX);
}

/** Tasarim adindan slug: A-Z0-9 ve tek tire. Sinira gore kisaltilir, bitisteki tire atilir. */
export function designSlug(displayName: string, max = DESIGN_SLUG_MAX): string {
  const slug = asciiFold(displayName)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.slice(0, max).replace(/-+$/g, "");
}

/** designId + profileId'den deterministik 4 hex karakter (buyuk harf). */
export function pairHash(designId: string, profileId: string, attempt = 0): string {
  // attempt > 0: ayni SKU zaten kullaniliyorsa farkli bir hash uretmek icin.
  const key = attempt === 0 ? `${designId}:${profileId}` : `${designId}:${profileId}:${attempt}`;
  return createHash("sha256").update(key).digest("hex").slice(0, HASH_LENGTH).toUpperCase();
}

export function generateSku(input: {
  profileName: string;
  designName: string;
  designId: string;
  profileId: string;
  /** Cakisma durumunda artirilir (0 = varsayilan). */
  attempt?: number;
}): string {
  const profile = profileCode(input.profileName);
  const hash = pairHash(input.designId, input.profileId, input.attempt ?? 0);
  // PROFIL-TASARIM-HASH: iki tire + hash ayrilir; tasarim slug'i kalan yeri alir.
  const room = SKU_MAX_LENGTH - profile.length - hash.length - 2;
  const design = designSlug(input.designName, Math.min(DESIGN_SLUG_MAX, room));
  const parts = [profile, design, hash].filter(Boolean);
  return parts.join("-");
}

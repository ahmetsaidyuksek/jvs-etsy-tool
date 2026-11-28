// Nis anahtar sozcugu yardimcilari: SAF.

export const KEYWORD_MAX = 80;

/** Kucuk harf, tek bosluk, harf/rakam/bosluk/'/&/- disindakiler atilir; en fazla 80 karakter. */
export function normalizeKeyword(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9&\- ]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, KEYWORD_MAX)
    .trim();
}

/** Giyim sozcukleri: arama bunlardan birini icermiyorsa "shirt" eklenebilir (sonuclar tisorte odaklanir). */
const APPAREL = ["shirt", "shirts", "tee", "tees", "tshirt", "t-shirt", "sweatshirt", "sweatshirts", "hoodie", "hoodies", "crewneck", "top", "tank"];
export const APPAREL_RE = /\b(t-?shirts?|shirts?|tees?|tshirts?|sweatshirts?|hoodies?|crewnecks?|tank tops?|pullovers?|sweaters?)\b/i;

export function hasApparelWord(keyword: string): boolean {
  return normalizeKeyword(keyword)
    .split(" ")
    .some((w) => APPAREL.includes(w));
}

/** "teacher valentine" -> "teacher valentine shirt"; zaten giyim sozcugu varsa aynen. */
export function apparelize(keyword: string): string {
  const k = normalizeKeyword(keyword);
  if (!k || hasApparelWord(k)) return k;
  return `${k} shirt`.slice(0, KEYWORD_MAX);
}

const STOP = new Set(["a", "an", "the", "and", "or", "for", "of", "to", "in", "on", "with", "my", "your", "is", "it", "gift", "gifts"]);

/** Kapsam esleme icin anlamli sozcukler (giyim ve dolgu sozcukleri haric). */
export function keywordTokens(keyword: string): string[] {
  return normalizeKeyword(keyword)
    .split(" ")
    .filter((w) => w.length > 1 && !STOP.has(w) && !APPAREL.includes(w));
}

/** Metin (baslik + etiketler) anahtar sozcugun tum anlamli sozcuklerini iceriyor mu? (tam sozcuk, cogul -s toleransli) */
export function textMatchesKeyword(text: string, keyword: string): boolean {
  const tokens = keywordTokens(keyword);
  if (tokens.length === 0) return false;
  const words = new Set(normalizeKeyword(text).split(" "));
  return tokens.every((t) => words.has(t) || words.has(`${t}s`) || (t.endsWith("s") && words.has(t.slice(0, -1))));
}

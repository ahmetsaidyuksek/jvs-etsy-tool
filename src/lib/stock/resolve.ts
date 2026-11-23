// Siparis kalemi -> bos urun stogu (urun, renk, beden) cozumu. Saf modul ("server-only" yok).
//
// ESLEME TASARIMI (ProfileStockRule): bir profilin beden varyasyon degerleri genelde "<grup> / <beden>" bicimindedir
// ("Short Sleeve / S", "Long Sleeve / M", "Sweatshirt / L", "Youth / XS"). Her kural bir `sizePrefix` (grup) ve bir bos urun tasir:
//   - beden degeri prefix ile BASLIYORSA (buyuk/kucuk harf duyarsiz, ardindan ayirici ya da bitis) kural uyar; stok bedeni = prefix ve ayirici atilmis kalan ("M").
//   - prefix bos kural "her beden" demektir (son care); stok bedeni = beden degerinin kendisi.
//   - birden cok kural uyarsa en uzun prefix kazanir.
// Stok rengi = kalemin renk degeri (profilin renk varyasyonu). Dort gruplu gercek bir profil dort kuralla eslenir.

export type StockRule = { profileId: string; sizePrefix: string; productId: string };

export type BlankRef = { productId: string; color: string; size: string };

export type UnmatchedReason = "no-profile" | "no-rule" | "no-color" | "no-size";

export type BlankResolution = ({ ok: true } & BlankRef) | { ok: false; reason: UnmatchedReason };

const SEPARATORS = /^[\s/\|:\-–—]+/;
const norm = (s: string) => s.trim().toLowerCase();

/** Beden degeri prefix ile basliyorsa kalan (ayirici atilmis; kalan bossa null), baslamiyorsa undefined. Bos prefix: degerin kendisi. */
export function stripSizePrefix(value: string, prefix: string): string | null | undefined {
  const v = value.trim();
  const p = prefix.trim();
  if (!p) return v || null;
  if (!norm(v).startsWith(norm(p))) return undefined;
  const rest = v.slice(p.length);
  if (rest === "") return null; // beden degeri yalnizca grup adi
  if (!SEPARATORS.test(rest)) return undefined; // "Long Sleeveless" prefix "Long Sleeve" ile eslesmesin
  const size = rest.replace(SEPARATORS, "").trim();
  return size || null;
}

/** Profilin kurallari icinde bu beden degerine uyan kural ve stok bedeni; yoksa null. */
export function matchRule(rules: readonly StockRule[], profileId: string, sizeValue: string): { rule: StockRule; size: string } | null {
  const mine = rules.filter((r) => r.profileId === profileId).sort((a, b) => b.sizePrefix.trim().length - a.sizePrefix.trim().length);
  for (const rule of mine) {
    const size = stripSizePrefix(sizeValue, rule.sizePrefix);
    if (size) return { rule, size };
  }
  return null;
}

export function resolveBlank(
  rules: readonly StockRule[],
  line: { profileId: string | null; color: string | null; size: string | null },
): BlankResolution {
  if (!line.profileId) return { ok: false, reason: "no-profile" };
  const color = line.color?.trim() ?? "";
  if (!color) return { ok: false, reason: "no-color" };
  const sizeValue = line.size?.trim() ?? "";
  if (!sizeValue) return { ok: false, reason: "no-size" };
  const m = matchRule(rules, line.profileId, sizeValue);
  if (!m) return { ok: false, reason: "no-rule" };
  return { ok: true, productId: m.rule.productId, color, size: m.size };
}

/** Stok satiri anahtari (renk ve beden buyuk/kucuk harf duyarsiz). */
export const stockKey = (productId: string, color: string, size: string) => `${productId}\u0000${norm(color)}\u0000${norm(size)}`;

/** Duz renk x beden izgarasi icin beden siralama anahtari: bilinen standart sira, sonra alfabetik. */
const SIZE_ORDER = ["xxs", "xs", "s", "m", "l", "xl", "2xl", "xxl", "3xl", "xxxl", "4xl", "5xl"];
export function compareSizes(a: string, b: string): number {
  const ia = SIZE_ORDER.indexOf(norm(a));
  const ib = SIZE_ORDER.indexOf(norm(b));
  if (ia >= 0 && ib >= 0) return ia - ib;
  if (ia >= 0) return -1;
  if (ib >= 0) return 1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/** Bir profilin beden degerleri icin onizleme ("Bu varyasyon -> urun, renk, beden"). */
export function previewRule(rules: readonly StockRule[], profileId: string, sizeValue: string, colorValue: string): BlankResolution {
  return resolveBlank(rules, { profileId, size: sizeValue, color: colorValue });
}

/** Bir profil + urun icin stok izgarasi: urune giden her beden degerinin stok bedeni x profilin renkleri (yinelenenler atilir). */
export function gridFromProfile(rules: readonly StockRule[], profileId: string, productId: string, sizeValues: readonly string[], colorValues: readonly string[]): { color: string; size: string }[] {
  const sizes: string[] = [];
  for (const v of sizeValues) {
    const m = matchRule(rules, profileId, v);
    if (m && m.rule.productId === productId && !sizes.some((x) => norm(x) === norm(m.size))) sizes.push(m.size);
  }
  const colors = colorValues.map((c) => c.trim()).filter((c, i, a) => c && a.findIndex((x) => norm(x) === norm(c)) === i);
  return colors.flatMap((color) => sizes.map((size) => ({ color, size })));
}

/** Profilin beden degerlerinden "Grup / Beden" gruplari (son ayiriciya gore on ek); gruplu degilse bos. */
export function detectPrefixes(sizeValues: readonly string[]): string[] {
  const out: string[] = [];
  for (const v of sizeValues) {
    const m = /^(.+?)\s*[/|:]\s*[^/|:]+$/.exec(v.trim());
    const g = m?.[1].trim();
    if (g && !out.some((x) => norm(x) === norm(g))) out.push(g);
  }
  return out;
}

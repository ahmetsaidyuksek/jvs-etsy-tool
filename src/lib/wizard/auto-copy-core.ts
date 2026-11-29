// Otomatik baslik ve etiket: SAF kurallar (yapay zeka yok). Girdi: bolum adi (nis ifadesi), urun turu, Etsy'deki rakip etiketleri
// ve baslik ifadeleri (Nis bulucu), etiket kutuphanesi. Etsy sinirlari: baslik <= 140 karakter, en fazla 13 etiket, etiket <= 20 karakter.

export const AUTO_TITLE_MAX = 140;
export const AUTO_TAGS_MAX = 13;
export const AUTO_TAG_LEN = 20;

const len = (s: string) => [...s].length;
const SMALL = new Set(["a", "an", "and", "for", "of", "the", "to", "in", "on", "with", "or", "at", "by"]);

/** "teacher valentine shirt" -> "Teacher Valentine Shirt" (kucuk baglaclar haric). */
export function titleCase(s: string): string {
  return s
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((w, i) => (i > 0 && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/** Bolum adindan arama ifadesi: kod/sayi ekleri ve parantezler atilir ("Teacher Valentine (TV)" -> "teacher valentine"). */
export function sectionKeyword(name: string): string {
  return name
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[_/|\\-]+/g, " ")
    .replace(/\b[A-Za-z]{1,5}\d+\b/g, " ")
    .replace(/\b\d+\b/g, " ")
    .replace(/[^\p{L}\p{N}'& ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Katalog giysi turunden alicinin aradigi urun sozcugu. */
export function productWord(garmentType: string | null | undefined, profileName?: string | null): string {
  const g = `${garmentType ?? ""} ${profileName ?? ""}`.toLowerCase();
  if (/hood/.test(g)) return "Hoodie";
  if (/sweat ?shirt|crewneck|crew neck/.test(g)) return "Sweatshirt";
  if (/long ?sleeve/.test(g)) return "Long Sleeve Shirt";
  if (/tank/.test(g)) return "Tank Top";
  if (/baby tee|crop/.test(g)) return "Baby Tee";
  if (/onesie|bodysuit|one piece/.test(g)) return "Baby Onesie";
  if (/mug/.test(g)) return "Mug";
  if (/tumbler/.test(g)) return "Tumbler";
  if (/tote|bag/.test(g)) return "Tote Bag";
  if (/ornament/.test(g)) return "Ornament";
  if (/doormat|door mat/.test(g)) return "Doormat";
  if (/sign/.test(g)) return "Yard Sign";
  if (/hat|cap|beanie/.test(g)) return "Hat";
  return "Shirt";
}

const norm = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Etiketler: once mevcut etiketler, sonra kutuphane, sonra nis ifadesi ve urun, sonra Etsy'de en cok kullanilan rakip etiketleri.
 * 20 karakteri asan ve tekrarlanan etiketler atlanir; en fazla 13.
 */
export function buildAutoTags(input: { existing: readonly string[]; library: readonly string[]; keyword: string; product: string; competitor: readonly string[] }): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const t = norm(raw).replace(/[^\p{L}\p{N}'& -]+/gu, "").trim();
    if (!t || len(t) > AUTO_TAG_LEN || seen.has(t) || out.length >= AUTO_TAGS_MAX) return;
    seen.add(t);
    out.push(t);
  };
  for (const t of input.existing) push(t);
  for (const t of input.library) push(t);
  const kw = norm(input.keyword);
  const prod = norm(input.product);
  if (kw) {
    push(kw);
    push(`${kw} ${prod}`);
  }
  for (const t of input.competitor) push(t);
  if (kw) push(`${kw} gift`);
  return out;
}

/**
 * Baslik: "Nis Ifadesi Urun, Rakip Ifade 1, Rakip Ifade 2, ... Gift" — tekrar eden sozcukler eklenmez, 140 karakteri gecmez.
 * Nis ifadesi bossa urun ve rakip ifadeleri kullanilir.
 */
export function buildAutoTitle(input: { keyword: string; product: string; phrases: readonly string[] }): string {
  const kw = titleCase(input.keyword);
  const product = input.product;
  const head = kw ? (kw.toLowerCase().includes(product.toLowerCase()) ? kw : `${kw} ${product}`) : product;
  const used = new Set(head.toLowerCase().split(/\s+/));
  const parts = [head];
  let total = len(head);
  for (const raw of input.phrases) {
    const p = titleCase(raw);
    const words = p.toLowerCase().split(/\s+/);
    if (words.every((w) => used.has(w))) continue;
    const add = `, ${p}`;
    if (total + len(add) > AUTO_TITLE_MAX) continue;
    parts.push(p);
    total += len(add);
    for (const w of words) used.add(w);
    if (parts.length >= 5) break;
  }
  if (!used.has("gift") && total + len(", Gift") <= AUTO_TITLE_MAX) parts.push("Gift");
  return parts.join(", ").slice(0, AUTO_TITLE_MAX).trim();
}

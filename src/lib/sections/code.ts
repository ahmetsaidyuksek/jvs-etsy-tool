// Bolum kodu / SKU kodu icin saf yardimcilar (istemci ve sunucuda kullanilabilir; "server-only" icermez).
import { asciiFold } from "@/lib/text/ascii-fold";

/** Etsy magaza bolumu basligi en fazla 24 karakterdir (Etsy arayuzundeki sinir). */
export { SECTION_TITLE_MAX as SECTION_NAME_MAX } from "@/lib/etsy/limits";
export const SECTION_CODE_MIN = 2;
export const SECTION_CODE_MAX = 6;
export const SECTION_CODE_RE = /^[A-Z0-9]{2,6}$/;

/**
 * Bolum adindan kod onerir: Turkce harfler ASCII'ye cevrilir, buyuk harf yapilir.
 * Birden cok kelime -> bas harfler (en fazla 4), tek kelime -> ilk 3 harf.
 * Mevcut kodlarla cakisirsa 2, 3... eklenir ("HAL" -> "HAL2").
 */
export function suggestSectionCode(name: string, existingCodes: Iterable<string> = []): string {
  const words = asciiFold(name)
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);
  let base: string;
  if (words.length === 0) base = "SEC";
  else if (words.length >= 2) base = words.map((w) => w[0]).join("").slice(0, 4);
  else base = words[0].slice(0, 3);
  if (base.length < SECTION_CODE_MIN) base = base.padEnd(SECTION_CODE_MIN, "X");

  const taken = new Set([...existingCodes].map((c) => c.toUpperCase()));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = String(n);
    const candidate = `${base.slice(0, SECTION_CODE_MAX - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** SKU kodu: <BOLUM KODU>-<4 haneli sayi>; sayi 9999'u gecerse 5 hane. */
export function formatSkuCode(sectionCode: string, n: number): string {
  return `${sectionCode}-${n.toString().padStart(4, "0")}`;
}

/**
 * Bölümde verilecek sıradaki SKU numaraları: önce silinmiş SKU'ların bıraktığı boşluklar (küçükten büyüğe),
 * sonra en büyük numaranın devamı. Bölümde hiç SKU yoksa 1'den başlar.
 * Örnek: kullanılan 1-10 ama 7 yok → [7, 11, 12, ...].
 */
export function pickFreeSkuNumbers(used: Iterable<number>, count: number): number[] {
  const taken = new Set<number>();
  for (const n of used) if (Number.isInteger(n) && n > 0) taken.add(n);
  const out: number[] = [];
  for (let n = 1; out.length < count; n++) {
    if (!taken.has(n)) out.push(n);
  }
  return out;
}

/** Bölümde sıradaki (ilk boş) SKU numarası. */
export function nextFreeSkuNumber(used: Iterable<number>): number {
  return pickFreeSkuNumbers(used, 1)[0];
}

// Form para yardimcilari (saf; React yok). form-parts.tsx bunlari yeniden disa aktarir.

export function dollars(cents: number | null): string {
  return cents == null ? "" : (cents / 100).toFixed(2);
}

/** Bos -> null; gecersiz -> NaN (zod "sayi olmali" der); "12,5" ve "12.5" kabul edilir. */
export function num(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (t === "") return null;
  return Number(t);
}

export function centsOf(s: string): number | null {
  const n = num(s);
  return n == null || Number.isNaN(n) ? null : Math.round(n * 100);
}

export function usd(cents: number): string {
  return `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

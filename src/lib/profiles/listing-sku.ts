// Ilan (Etsy) SKU'su uretimi: `<SKU kodu>-<profil kodu>`; cakismada -2, -3... Saf; "server-only" yok.
import { SKU_MAX_LENGTH, profileCode } from "./sku";

/** `<SKU kodu>-<profil kodu>` (en fazla 32 karakter, [A-Z0-9-]). */
export function baseListingSku(skuCode: string, profileName: string): string {
  return `${skuCode}-${profileCode(profileName)}`.slice(0, SKU_MAX_LENGTH).replace(/-+$/, "");
}

export function withSuffix(base: string, n: number): string {
  if (n <= 1) return base;
  const suffix = `-${n}`;
  return `${base.slice(0, SKU_MAX_LENGTH - suffix.length).replace(/-+$/, "")}${suffix}`;
}

/** `taken` icinde olmayan ilk ilan SKU'su (kok, kok-2, kok-3...). Karsilastirma buyuk/kucuk harfsiz. */
export function pickFreeListingSku(root: string, taken: ReadonlySet<string>): string {
  const lower = new Set([...taken].map((s) => s.toLowerCase()));
  for (let n = 1; n < 10_000; n++) {
    const candidate = withSuffix(root, n);
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
  throw new Error("Could not generate a unique SKU.");
}

// Urun sayisi sinirlari ve model dogrulamasi. Saf. Kaynak: Etsy "Third Variation Tutorial" / Listings Tutorial:
//  - 3 varyasyonlu ilanda en fazla 2500 urun; 400: herhangi bir *_on_property alani TUM varyasyon ozelliklerini iceriyorsa
//    (ve 3'ten az varyasyonda her zaman).
//  - price/quantity/sku/readiness_state *_on_property: 0, 1 ya da TUM ozellik (3 varyasyonda 2 olamaz).
import { VARIATION_OPTIONS_MAX, validateVariationValue } from "@/lib/etsy/limits";
import { enabledCount, productCount, validatePriceMode } from "./combos";
import { MAX_VARIATIONS, type PriceMode, type VariationModel } from "./types";

import { MAX_PRODUCTS, MAX_PRODUCTS_THREE_VARIATIONS } from "@/lib/etsy/limits";

export const MAX_PRODUCTS_DEFAULT = MAX_PRODUCTS;
export { MAX_PRODUCTS_THREE_VARIATIONS };

/**
 * Urun sinirini hesaplar. `onAllProperties`: price/quantity/sku alanlarindan herhangi biri TUM ozellikleri iceriyor mu
 * (fiyat kipi "all" ya da adet/SKU tum ozelliklere bagli). 3 varyasyon yoksa her zaman 400.
 */
export function productCap(variationCount: number, onAllProperties: boolean): number {
  return variationCount >= 3 && !onAllProperties ? MAX_PRODUCTS_THREE_VARIATIONS : MAX_PRODUCTS_DEFAULT;
}

/** Modelin urun siniri (fiyat kipine gore; kayitli kip yoksa "all" varsayilmaz: eski modda 2 varyasyonda zaten 400). */
export function modelProductCap(model: Pick<VariationModel, "variations" | "priceMode">): number {
  const n = model.variations.length;
  return productCap(n, isPriceOnAll(model.priceMode, n));
}

/** Fiyat tum varyasyon ozelliklerine bagli mi? (kayitli kip yok -> 3 varyasyonda en kotu durum "all" sayilir.) */
export function isPriceOnAll(mode: PriceMode | null, variationCount: number): boolean {
  if (variationCount === 0) return false;
  if (mode === null) return true;
  return mode === "all";
}

/** Urun sayisi siniri asildiysa Turkce hata. */
export function checkProductLimit(count: number, cap: number): string | null {
  return count > cap ? `Toplam ürün sayısı en fazla ${cap} olabilir (şu an ${count})` : null;
}

export function modelLimitError(model: Pick<VariationModel, "variations" | "priceMode">): string | null {
  return checkProductLimit(productCount(model.variations), modelProductCap(model));
}

const norm = (s: string) => s.trim().toLowerCase();

/** Modelin tum dogrulamasi (ilk hatayi doner). Bos model (varyasyon yok) gecerlidir. */
export function validateModel(model: VariationModel): string | null {
  const vars = model.variations;
  if (vars.length > MAX_VARIATIONS) return `En fazla ${MAX_VARIATIONS} varyasyon özelliği eklenebilir`;
  if (vars.filter((v) => v.isColor).length > 1) return "Yalnızca bir varyasyon renk varyasyonu olabilir";
  const names = new Set<string>();
  for (const v of vars) {
    const nameErr = validateVariationValue(v.name, "Varyasyon adı");
    if (nameErr) return nameErr;
    if (names.has(norm(v.name))) return `Varyasyon adları benzersiz olmalı: "${v.name}"`;
    names.add(norm(v.name));
    if (v.values.length === 0) return `"${v.name}" varyasyonunda en az 1 değer olmalı`;
    if (v.values.length > VARIATION_OPTIONS_MAX) return `Bir varyasyonda en fazla ${VARIATION_OPTIONS_MAX} seçenek olabilir (şu an ${v.values.length})`;
    const seen = new Set<string>();
    for (const x of v.values) {
      const e = validateVariationValue(x.value, `"${v.name}" değeri`);
      if (e) return e;
      if (seen.has(norm(x.value))) return `"${v.name}" değerleri benzersiz olmalı: "${x.value}"`;
      seen.add(norm(x.value));
    }
  }
  const modeErr = validatePriceMode(model.priceMode, vars.length);
  if (modeErr) return modeErr;
  const limit = modelLimitError(model);
  if (limit) return limit;
  if (vars.length > 0 && enabledCount(model) === 0) return "En az bir varyasyon kombinasyonu etkin olmalı";
  return null;
}

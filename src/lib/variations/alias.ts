// Eski fiyat kipi adlari (none | size | color | both | variation:2) <-> genel PriceMode. Saf.
// Ilanlarin veritabani degeri (Listing.priceVaryOn) ve eski arayuz bu adlari kullanmaya devam eder (geri donus guvenligi).
// ILAN duzeyinde eslestirme KONUMA gore yapilir: size = 1. varyasyon (variation:0), color = 2. varyasyon (variation:1),
// variation:2 = 3. varyasyon, both = all.
import type { PriceMode } from "./types";

export type VaryOnAlias = "none" | "size" | "color" | "both" | "variation:2";

export function priceModeToVaryOn(mode: PriceMode | null): VaryOnAlias | null {
  switch (mode) {
    case null:
      return null;
    case "none":
      return "none";
    case "all":
      return "both";
    case "variation:0":
      return "size";
    case "variation:1":
      return "color";
    default:
      return "variation:2";
  }
}

/** variationCount: ilandaki varyasyon sayisi; "size"/"color" o kadar varyasyon yoksa "none" (hicbir sey degismez) sayilir. */
export function varyOnToPriceMode(v: string | null | undefined, variationCount = 3): PriceMode | null {
  switch (v) {
    case "none":
      return "none";
    case "both":
      return variationCount > 0 ? "all" : "none";
    case "size":
      return variationCount > 0 ? "variation:0" : "none";
    case "color":
      // Tek varyasyonlu ilanda "color" onceki davranisla ayni sekilde o tek varyasyonu secer.
      return variationCount > 1 ? "variation:1" : variationCount === 1 ? "variation:0" : "none";
    case "variation:2":
      return variationCount > 2 ? "variation:2" : "all";
    default:
      return null;
  }
}

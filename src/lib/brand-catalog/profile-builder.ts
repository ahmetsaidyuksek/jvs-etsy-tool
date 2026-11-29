// Katalog modelinden profil varyasyonlari (Size + Color) ve aciklama sablonu uretir. Saf.
import { MAX_PRODUCTS } from "@/lib/etsy/limits";
import type { ProfileInput } from "@/lib/profiles/types";
import { brandLabel, etsyColorName } from "./catalog";
import type { CatalogColor, CatalogStyle } from "./types";

export const CATALOG_DEFAULT_PRICE = 24.99;

export type ShadeOverrides = ReadonlyMap<string, "light" | "dark"> | undefined;

/** Etsy sinirina gore bir modelde en fazla kac renk secilebilir (beden x renk <= 400, renk basina <= 70). */
export function maxColorsFor(style: CatalogStyle): number {
  return Math.min(70, Math.floor(MAX_PRODUCTS / Math.max(1, style.sizes.length)));
}

/** 1. varyasyon "Size" (model bedenleri), 2. varyasyon "Color" (renk olarak isaretli, tonlariyla). */
export function buildCatalogVariations(style: CatalogStyle, colors: readonly CatalogColor[], shades?: ShadeOverrides): NonNullable<ProfileInput["variations"]> {
  return {
    variations: [
      { name: "Size", isColor: false, values: style.sizes.map((value) => ({ value })) },
      { name: "Color", isColor: true, values: colors.map((c) => ({ value: etsyColorName(c.name), shade: shades?.get(c.name) ?? c.shade })) },
    ],
    priceMode: "none",
    combos: [],
  };
}

/** Profil adi: "Comfort Colors 1717 Tee" gibi. */
export function catalogProfileName(style: CatalogStyle): string {
  const kind = style.garmentType === "T-Shirt" ? "Tee" : style.garmentType === "Long Sleeve" ? "Long Sleeve Tee" : style.garmentType;
  return `${brandLabel(style)} ${kind}`;
}

/** Yeni profilin aciklama sablonu (yeni sablon kodlariyla). */
export function catalogDescriptionTemplate(multi = false): string {
  if (multi) return ["{title}", "", "Available styles:", "{models}", "", "{size_chart}", "", "Available colors: {colors}", "{availability}", "", "Care: {care}"].join("\n");
  return ["{title}", "", "Brand and fabric: {brand}", "{fabric}", "", "{size_chart}", "", "Available colors: {colors}", "{availability}", "", "Care: {care}"].join("\n");
}

export type CatalogProfileInputOpts = { colors: readonly CatalogColor[]; shades?: ShadeOverrides; name?: string; price?: number };

/** Katalog modelinden yeni profil girdisi (pasif; yerel). Hata varsa mesaj. */
export function buildCatalogProfileInput(style: CatalogStyle, opts: CatalogProfileInputOpts): { ok: true; input: ProfileInput } | { ok: false; error: "noColors" | "tooMany"; max: number; count: number } {
  if (opts.colors.length === 0) return { ok: false, error: "noColors", max: maxColorsFor(style), count: 0 };
  const max = maxColorsFor(style);
  if (opts.colors.length > max) return { ok: false, error: "tooMany", max, count: opts.colors.length };
  return {
    ok: true,
    input: {
      name: opts.name?.trim() || catalogProfileName(style),
      isActive: false,
      description: catalogDescriptionTemplate(),
      price: opts.price ?? CATALOG_DEFAULT_PRICE,
      variations: buildCatalogVariations(style, opts.colors, opts.shades),
      catalogStyle: style.key,
    },
  };
}

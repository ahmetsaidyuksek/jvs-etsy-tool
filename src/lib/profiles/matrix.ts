// Beden x renk fiyat/maliyet matrisi. Saf fonksiyonlar; tum tutarlar SENT. Client ve server tarafinda kullanilir.
import type { PriceMatrixEntry } from "@/lib/listing-types";
import { calcProfit, type EtsyFeeConfig, type ProfitResult } from "./fees";
import { MAX_PRODUCTS, type CellOverride, type ColorOption, type SizeOption } from "./types";

export const CELL_SEP = "\u0001";
export const cellKey = (size: string, color: string) => `${size}${CELL_SEP}${color}`;

/** Etsy: beden x renk urun sayisi. Bir ozellik bossa digeri kadar urun vardir (en az 1). */
export function productCount(sizeCount: number, colorCount: number): number {
  return Math.max(sizeCount, 1) * Math.max(colorCount, 1);
}

export function isOverProductLimit(sizeCount: number, colorCount: number): boolean {
  return productCount(sizeCount, colorCount) > MAX_PRODUCTS;
}

type MatrixProfile = {
  price: number;
  baseCostCents: number | null;
  buyerShippingCents?: number | null;
  sizes: Pick<SizeOption, "value" | "priceCents" | "costCents">[];
  cellOverrides: CellOverride[];
};

export type CellValues = {
  size: string;
  color: string;
  priceCents: number;
  costCents: number | null;
  /** Fiyat hucreye ozel mi (beden/baz degil) */
  priceOverridden: boolean;
  costOverridden: boolean;
};

/** Hucrenin etkin degerleri: hucre ayari > beden degeri > baz deger. */
export function effectiveCell(profile: MatrixProfile, size: string, color: string): CellValues {
  const ov = profile.cellOverrides.find((c) => c.size === size && c.color === color);
  const sz = profile.sizes.find((s) => s.value === size);
  const priceCents = ov?.priceCents ?? sz?.priceCents ?? profile.price;
  const costCents = ov?.costCents ?? sz?.costCents ?? profile.baseCostCents;
  return {
    size,
    color,
    priceCents,
    costCents,
    priceOverridden: ov?.priceCents != null,
    costOverridden: ov?.costCents != null,
  };
}

/** Tum beden x renk hucreleri (beden sirasiyla). Renk yoksa/beden yoksa tek eksenli liste. */
export function listCells(
  profile: MatrixProfile,
  colors: readonly Pick<ColorOption, "value">[],
): CellValues[] {
  const sizes = profile.sizes.length > 0 ? profile.sizes.map((s) => s.value) : [""];
  const cols = colors.length > 0 ? colors.map((c) => c.value) : [""];
  return sizes.flatMap((s) => cols.map((c) => effectiveCell(profile, s, c)));
}

export function cellProfit(
  cell: Pick<CellValues, "priceCents" | "costCents">,
  buyerShippingCents: number | null | undefined,
  fees?: Partial<EtsyFeeConfig>,
): ProfitResult | null {
  if (cell.costCents == null) return null;
  return calcProfit({ priceCents: cell.priceCents, costCents: cell.costCents, buyerShippingCents, fees });
}

/**
 * Ilan icin beden x renk fiyatlari. Anahtar sirasi varyasyon gruplarinin sirasidir
 * (1. beden, 2. renk). Hic renk/beden yoksa tek anahtarli girdiler uretilir.
 */
export function buildPriceMatrix(
  profile: MatrixProfile,
  colors: readonly Pick<ColorOption, "value">[],
): PriceMatrixEntry[] {
  const hasSizes = profile.sizes.length > 0;
  const hasColors = colors.length > 0;
  if (!hasSizes && !hasColors) return [];
  return listCells(profile, colors).map((c) => ({
    keys: [hasSizes ? c.size : null, hasColors ? c.color : null].filter((k): k is string => k !== null),
    priceCents: c.priceCents,
  }));
}

/** Ilan fiyati: Etsy "en dusuk olasi fiyat". */
export function minPriceCents(entries: PriceMatrixEntry[], fallback: number): number {
  return entries.length > 0 ? Math.min(...entries.map((e) => e.priceCents)) : fallback;
}

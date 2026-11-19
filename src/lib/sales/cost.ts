// Tahmini uretim maliyeti: eslesen profilin beden x renk maliyeti (mevcut effectiveCell cozumleme kurali). Saf.
import { effectiveCell } from "@/lib/profiles/matrix";
import type { CellOverride, ColorOption, SizeGroupPrice, SizeOption } from "@/lib/profiles/types";
import type { PriceVaryOn } from "@/lib/listing-types";

export type CostProfile = {
  price: number;
  baseCostCents: number | null;
  sizes: SizeOption[];
  colors: ColorOption[];
  cellOverrides: CellOverride[];
  priceVaryOn: PriceVaryOn | null;
  sizeGroupPrices: SizeGroupPrice[];
  sizeName: string;
  colorName: string;
};

const canon = (values: readonly { value: string }[], v: string | null): string => {
  if (!v) return "";
  const t = v.trim().toLowerCase();
  return values.find((o) => o.value.trim().toLowerCase() === t)?.value ?? v.trim();
};

/** Birim maliyet (sent); profil yoksa veya maliyet tanimli degilse null (= bilinmiyor). */
export function unitCostCents(profile: CostProfile | null | undefined, size: string | null, color: string | null): number | null {
  if (!profile) return null;
  const cell = effectiveCell(profile, canon(profile.sizes, size), canon(profile.colors, color));
  return cell.costCents;
}

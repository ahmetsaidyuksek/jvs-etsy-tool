// Beden x renk fiyat/maliyet matrisi. Saf fonksiyonlar; tum tutarlar SENT. Client ve server tarafinda kullanilir.
import { inferPriceVaryOnFromGrid, type PriceMatrixEntry, type PriceVaryOn } from "@/lib/listing-types";
import { calcProfit, type EtsyFeeConfig, type ProfitResult } from "./fees";
import {
  MAX_PRODUCTS,
  sizeGroupOf,
  type CellOverride,
  type ColorOption,
  type SizeGroupPrice,
  type SizeOption,
} from "./types";

export const CELL_SEP = "\u0001";
export const cellKey = (size: string, color: string) => `${size}${CELL_SEP}${color}`;

/** Etsy: beden x renk urun sayisi. Bir ozellik bossa digeri kadar urun vardir (en az 1). */
export function productCount(sizeCount: number, colorCount: number): number {
  return Math.max(sizeCount, 1) * Math.max(colorCount, 1);
}

export function isOverProductLimit(sizeCount: number, colorCount: number): boolean {
  return productCount(sizeCount, colorCount) > MAX_PRODUCTS;
}

type ColorPrices = Pick<ColorOption, "value" | "priceCents" | "costCents">;

type MatrixProfile = {
  price: number;
  baseCostCents: number | null;
  buyerShippingCents?: number | null;
  sizes: Pick<SizeOption, "value" | "priceCents" | "costCents">[];
  cellOverrides: CellOverride[];
  /** Renk fiyatlari (renge gore / beden ve renge gore kiplerinde); yoksa renk fiyati yok */
  colors?: ColorPrices[];
  /** Fiyat kipi; yok/null = eski davranis (hucre > beden > baz) */
  priceVaryOn?: PriceVaryOn | null;
  sizeGroupPrices?: SizeGroupPrice[];
};

export type CellValues = {
  size: string;
  color: string;
  priceCents: number;
  costCents: number | null;
  /** Fiyat hucreye ozel mi (beden/baz degil) */
  priceOverridden: boolean;
  costOverridden: boolean;
  /** Kombinasyon sunuluyor mu (false = Etsy'de is_enabled:false) */
  enabled: boolean;
};

/**
 * Hucrenin etkin degerleri. Kip (profile.priceVaryOn) onceligi belirler:
 *  - null/yok (eski): hucre > beden > baz (renk ve grup fiyatlari yok sayilir; eski verilerde hicbir sey degismez)
 *  - none  : baz
 *  - size  : beden > beden grubu > baz (her renkte ayni)
 *  - color : renk > baz (her bedende ayni)
 *  - both  : hucre > beden > beden grubu > renk > baz
 * Maliyet de ayni sirayi izler. `colors` verilirse (ornegin murekkep tonuna gore suzulmus liste) renk fiyatlari oradan okunur.
 */
export function effectiveCell(
  profile: MatrixProfile,
  size: string,
  color: string,
  colors?: readonly ColorPrices[],
): CellValues {
  const mode = profile.priceVaryOn ?? null;
  const ov = profile.cellOverrides.find((c) => c.size === size && c.color === color);
  const sz = profile.sizes.find((s) => s.value === size);
  const group = sizeGroupOf(size);
  const gp = group ? profile.sizeGroupPrices?.find((g) => g.group === group) : undefined;
  const col = (colors ?? profile.colors)?.find((c) => c.value === color);
  const enabled = ov?.enabled !== false;

  let priceCents: number;
  let costCents: number | null;
  let priceOverridden = false;
  let costOverridden = false;
  switch (mode) {
    case "none":
      priceCents = profile.price;
      costCents = profile.baseCostCents;
      break;
    case "size":
      priceCents = sz?.priceCents ?? gp?.priceCents ?? profile.price;
      costCents = sz?.costCents ?? gp?.costCents ?? profile.baseCostCents;
      break;
    case "color":
      priceCents = col?.priceCents ?? profile.price;
      costCents = col?.costCents ?? profile.baseCostCents;
      break;
    case "both":
      priceCents = ov?.priceCents ?? sz?.priceCents ?? gp?.priceCents ?? col?.priceCents ?? profile.price;
      costCents = ov?.costCents ?? sz?.costCents ?? gp?.costCents ?? col?.costCents ?? profile.baseCostCents;
      priceOverridden = ov?.priceCents != null;
      costOverridden = ov?.costCents != null;
      break;
    default:
      priceCents = ov?.priceCents ?? sz?.priceCents ?? profile.price;
      costCents = ov?.costCents ?? sz?.costCents ?? profile.baseCostCents;
      priceOverridden = ov?.priceCents != null;
      costOverridden = ov?.costCents != null;
  }
  return { size, color, priceCents, costCents, priceOverridden, costOverridden, enabled };
}

/** Tum beden x renk hucreleri (beden sirasiyla). Renk yoksa/beden yoksa tek eksenli liste. */
export function listCells(profile: MatrixProfile, colors: readonly ColorPrices[]): CellValues[] {
  const sizes = profile.sizes.length > 0 ? profile.sizes.map((s) => s.value) : [""];
  const cols = colors.length > 0 ? colors.map((c) => c.value) : [""];
  return sizes.flatMap((s) => cols.map((c) => effectiveCell(profile, s, c, colors)));
}

/** Profilin fiyatlarindan kip cikarir (kayitli kip null iken): eski kurala gore hesaplanan, etkin hucre fiyatlari. */
export function inferPriceVaryOn(profile: MatrixProfile, colors: readonly ColorPrices[] = profile.colors ?? []): PriceVaryOn {
  const legacy: MatrixProfile = { ...profile, priceVaryOn: null };
  return inferPriceVaryOnFromGrid(
    listCells(legacy, colors)
      .filter((c) => c.enabled)
      .map((c) => ({ size: c.size, color: c.color, price: c.priceCents })),
  );
}

/** Kayitli kip varsa o, yoksa (eski satir) cikarilan kip. */
export function resolvePriceVaryOn(profile: MatrixProfile): PriceVaryOn {
  return profile.priceVaryOn ?? inferPriceVaryOn(profile);
}

// --- Etkin/devre disi kombinasyonlar ----------------------------------------------------

type CellRef = { size: string; color: string };

export function isCellEnabled(overrides: readonly CellOverride[], size: string, color: string): boolean {
  return overrides.find((c) => c.size === size && c.color === color)?.enabled !== false;
}

/**
 * Hucreleri etkin/devre disi yapar; yeni dizi dondurur. Etkin yapilinca enabled anahtari kaldirilir;
 * fiyat, maliyet ve devre disi bilgisi kalmayan ayarlar silinir.
 */
export function setCellsEnabled(overrides: readonly CellOverride[], cells: readonly CellRef[], enabled: boolean): CellOverride[] {
  const targets = new Set(cells.map((c) => cellKey(c.size, c.color)));
  const out: CellOverride[] = [];
  const seen = new Set<string>();
  for (const o of overrides) {
    const k = cellKey(o.size, o.color);
    seen.add(k);
    if (!targets.has(k)) {
      out.push(o);
      continue;
    }
    const next: CellOverride = { size: o.size, color: o.color, priceCents: o.priceCents, costCents: o.costCents };
    if (!enabled) next.enabled = false;
    if (next.priceCents != null || next.costCents != null || next.enabled === false) out.push(next);
  }
  if (!enabled) {
    for (const c of cells) {
      const k = cellKey(c.size, c.color);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ size: c.size, color: c.color, priceCents: null, costCents: null, enabled: false });
    }
  }
  return out;
}

/** Etkin kombinasyon sayisi (beden x renk; bir eksen bossa digeri kadar). Yalnizca verilen beden/renklere ait ayarlar sayilir. */
export function enabledCount(
  sizes: readonly { value: string }[],
  colors: readonly { value: string }[],
  overrides: readonly CellOverride[],
): number {
  const total = productCount(sizes.length, colors.length);
  const s = new Set(sizes.length > 0 ? sizes.map((x) => x.value) : [""]);
  const c = new Set(colors.length > 0 ? colors.map((x) => x.value) : [""]);
  const off = new Set(
    overrides.filter((o) => o.enabled === false && s.has(o.size) && c.has(o.color)).map((o) => cellKey(o.size, o.color)),
  );
  return total - off.size;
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
 * Devre disi kombinasyonlar `enabled: false` ile gelir (etkinlerde anahtar yoktur).
 */
export function buildPriceMatrix(profile: MatrixProfile, colors: readonly ColorPrices[]): PriceMatrixEntry[] {
  const hasSizes = profile.sizes.length > 0;
  const hasColors = colors.length > 0;
  if (!hasSizes && !hasColors) return [];
  return listCells(profile, colors).map((c) => ({
    keys: [hasSizes ? c.size : null, hasColors ? c.color : null].filter((k): k is string => k !== null),
    priceCents: c.priceCents,
    ...(c.enabled ? {} : { enabled: false }),
  }));
}

/** Ilan fiyati: Etsy "en dusuk olasi fiyat" (devre disi kombinasyonlar sayilmaz; hepsi devre disiysa hepsi). */
export function minPriceCents(entries: PriceMatrixEntry[], fallback: number): number {
  const active = entries.filter((e) => e.enabled !== false);
  const use = active.length > 0 ? active : entries;
  return use.length > 0 ? Math.min(...use.map((e) => e.priceCents)) : fallback;
}

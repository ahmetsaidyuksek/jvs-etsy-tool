// Etsy ucret ve kar hesabi. Saf fonksiyonlar; tum tutarlar SENT.

export type EtsyFeeConfig = {
  listingFeeCents: number;
  /** 0.065 = %6.5 */
  transactionRate: number;
  paymentRate: number;
  paymentFixedCents: number;
  /** Offsite Ads orani; 0 = kapali */
  offsiteAdsRate?: number;
};

export const DEFAULT_FEE_CONFIG: Required<EtsyFeeConfig> = {
  listingFeeCents: 20,
  transactionRate: 0.065,
  paymentRate: 0.03,
  paymentFixedCents: 25,
  offsiteAdsRate: 0,
};

export type FeeBreakdown = {
  listingCents: number;
  transactionCents: number;
  paymentCents: number;
  offsiteCents: number;
};

export type ProfitResult = {
  /** Alicinin odedigi toplam (fiyat + kargo) */
  revenueCents: number;
  feesCents: number;
  fees: FeeBreakdown;
  costCents: number;
  profitCents: number;
  /** profit / revenue * 100 */
  marginPct: number;
};

export function calcProfit(args: {
  priceCents: number;
  costCents: number;
  buyerShippingCents?: number | null;
  fees?: Partial<EtsyFeeConfig>;
}): ProfitResult {
  const cfg = { ...DEFAULT_FEE_CONFIG, ...args.fees };
  const shipping = args.buyerShippingCents ?? 0;
  const revenueCents = args.priceCents + shipping;
  const fees: FeeBreakdown = {
    listingCents: Math.round(cfg.listingFeeCents),
    transactionCents: Math.round(revenueCents * cfg.transactionRate),
    paymentCents: Math.round(revenueCents * cfg.paymentRate) + Math.round(cfg.paymentFixedCents),
    offsiteCents: Math.round(revenueCents * (cfg.offsiteAdsRate ?? 0)),
  };
  const feesCents = fees.listingCents + fees.transactionCents + fees.paymentCents + fees.offsiteCents;
  const profitCents = revenueCents - feesCents - args.costCents;
  const marginPct = revenueCents > 0 ? (profitCents / revenueCents) * 100 : 0;
  return { revenueCents, feesCents, fees, costCents: args.costCents, profitCents, marginPct };
}

type EconomicsProfile = {
  price: number;
  baseCostCents: number | null;
  buyerShippingCents: number | null;
  sizes: { value: string; priceCents: number | null; costCents: number | null }[];
};

/** Bedenin etkin fiyat ve maliyeti (kendi degeri yoksa profil baz degeri). Beden yoksa tek satir doner. */
export function sizeEconomics(
  profile: EconomicsProfile,
  fees?: Partial<EtsyFeeConfig>,
): { label: string; priceCents: number; costCents: number | null; result: ProfitResult | null }[] {
  const rows = profile.sizes.length > 0 ? profile.sizes : [{ value: "Base price", priceCents: null, costCents: null }];
  return rows.map((s) => {
    const priceCents = s.priceCents ?? profile.price;
    const costCents = s.costCents ?? profile.baseCostCents;
    const result =
      costCents == null
        ? null
        : calcProfit({ priceCents, costCents, buyerShippingCents: profile.buyerShippingCents, fees });
    return { label: s.value, priceCents, costCents, result };
  });
}

/** En dusuk - en yuksek marj (%); maliyeti olan beden yoksa null. */
export function marginRange(profile: EconomicsProfile, fees?: Partial<EtsyFeeConfig>): { min: number; max: number } | null {
  const margins = sizeEconomics(profile, fees)
    .map((r) => r.result?.marginPct)
    .filter((m): m is number => m != null);
  if (margins.length === 0) return null;
  return { min: Math.min(...margins), max: Math.max(...margins) };
}

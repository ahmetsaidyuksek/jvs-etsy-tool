"use client";

import { validatePriceCents } from "@/lib/etsy/limits";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { MoneyInput } from "./form-parts";
import { centsOf, dollars } from "./money";
import { colorValues, type PricingColorRow, type PricingState } from "./pricing-state";
import { ProfitBadge } from "./profit-badge";

/**
 * Renge gore fiyat/maliyet: her renk icin bir satir. Bos = baz deger (gri yer tutucu).
 * Veri sunucuya gitmez; degisiklikler `onColorPatch` ile bildirilir.
 */
export function ColorPricesTable({
  state,
  feeConfig,
  colorName,
  onColorPatch,
}: {
  /** Yalnizca colors/basePrice/baseCost/buyerShipping okunur */
  state: PricingState;
  feeConfig: Required<EtsyFeeConfig>;
  colorName: string;
  onColorPatch: (key: string, patch: Partial<Pick<PricingColorRow, "price" | "cost">>) => void;
}) {
  const named = state.colors.filter((c) => c.value.trim());
  const ship = centsOf(state.buyerShipping ?? "");
  const baseP = centsOf(state.basePrice);
  const baseC = centsOf(state.baseCost);
  const noCells = { ...state, cells: {} };

  if (named.length === 0) return <p className="text-sm text-muted-foreground">Önce Renkler bölümünden renk ekleyin.</p>;

  return (
    <div className="space-y-2">
      <div className="hidden grid-cols-[minmax(8rem,1fr)_7.5rem_7.5rem_7rem] gap-2 px-1 text-xs text-muted-foreground sm:grid">
        <span>{colorName.trim() || "Renk"}</span>
        <span>Fiyat $ (boş: baz)</span>
        <span>Maliyet $ (boş: baz)</span>
        <span>Net kâr</span>
      </div>
      {named.map((c) => {
        const v = colorValues(noCells, c);
        return (
          <div key={c.key} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[minmax(8rem,1fr)_7.5rem_7.5rem_7rem]">
            <span className="col-span-2 truncate text-sm font-medium sm:col-span-1">{c.value}</span>
            <MoneyInput
              label={`${c.value} fiyat`}
              value={c.price}
              placeholder={baseP == null ? "baz" : dollars(baseP)}
              invalid={c.price.trim() !== "" && validatePriceCents(centsOf(c.price), "Renk fiyatı") != null}
              onChange={(val) => onColorPatch(c.key, { price: val })}
            />
            <MoneyInput
              label={`${c.value} maliyet`}
              value={c.cost}
              placeholder={baseC == null ? "baz" : dollars(baseC)}
              invalid={c.cost.trim() !== "" && centsOf(c.cost) == null}
              onChange={(val) => onColorPatch(c.key, { cost: val })}
            />
            <ProfitBadge priceCents={v.priceCents} costCents={v.costCents} shippingCents={ship} feeConfig={feeConfig} />
          </div>
        );
      })}
    </div>
  );
}

"use client";

import { useT } from "@/lib/i18n/client";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cellProfit } from "@/lib/profiles/matrix";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { cn } from "@/lib/utils";
import { marginClass, usd } from "./form-parts";

/** Net kar + marj (Etsy ucretleri dusulmus). Maliyet/fiyat yoksa soluk bir not gosterir. */
export function ProfitBadge({
  priceCents,
  costCents,
  shippingCents,
  feeConfig,
  className,
}: {
  priceCents: number | null;
  costCents: number | null;
  shippingCents: number | null;
  feeConfig: Required<EtsyFeeConfig>;
  className?: string;
}) {
  const t = useT();
  const profit =
    priceCents != null && priceCents > 0 && costCents != null
      ? cellProfit({ priceCents, costCents }, shippingCents, feeConfig)
      : null;
  if (!profit) return <p className={cn("text-[11px] text-muted-foreground", className)}>{t("pform.profitNoCost")}</p>;
  return (
    <Tooltip>
      <TooltipTrigger render={<p className={cn("cursor-help whitespace-nowrap text-[11px] tabular-nums", className)} />}>
        <span>{usd(profit.profitCents)}</span>{" "}
        <span className={cn("font-medium", marginClass(profit.marginPct))}>{profit.marginPct.toFixed(0)}%</span>
      </TooltipTrigger>
      <TooltipContent>
        <div className="space-y-0.5 tabular-nums">
          <div>{t("pform.profitSales", { value: usd(profit.revenueCents - (shippingCents ?? 0)) })}</div>
          <div>{t("pform.profitFee", { value: usd(profit.feesCents) })}</div>
          <div>{t("pform.profitCost", { value: usd(profit.costCents) })}</div>
          <div>{t("pform.profitNet", { value: usd(profit.profitCents) })}</div>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

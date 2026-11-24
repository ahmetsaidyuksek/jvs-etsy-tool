"use client";

import { Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useLocale, useT } from "@/lib/i18n/client";
import { SHIP_TIME_ZONE, classifyShipBy, daysUntilShip } from "@/lib/sales/ship-by";
import { cn } from "@/lib/utils";

const INTL: Record<string, string> = { tr: "tr-TR", en: "en-US", de: "de-DE" };

/**
 * Kargo tarihi rozeti: gecikmis kirmizi, bugun/yarin amber, digerleri sönük. `nowMs` sunucudan gelir
 * (render saflik kurali + sunucu/istemci tutarliligi icin).
 */
export function ShipByBadge({ shipBy, nowMs, className }: { shipBy: string | null; nowMs: number; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const date = shipBy ? new Date(shipBy) : null;
  if (!date) {
    return (
      <Badge variant="outline" className={cn("gap-1 text-muted-foreground", className)} data-testid="ship-by-none">
        <Truck className="size-3" aria-hidden />
        {t("shipBy.none")}
      </Badge>
    );
  }
  const now = new Date(nowMs);
  const urgency = classifyShipBy(date, now);
  const days = daysUntilShip(date, now) ?? 0;
  const label = new Intl.DateTimeFormat(INTL[locale] ?? "tr-TR", { day: "numeric", month: "short", timeZone: SHIP_TIME_ZONE }).format(date);
  const hint = urgency === "overdue" ? t("shipBy.overdue", { days: Math.abs(days) }) : urgency === "today" ? t("shipBy.today") : urgency === "tomorrow" ? t("shipBy.tomorrow") : t("shipBy.inDays", { days });
  return (
    <Badge
      variant="outline"
      title={`${t("shipBy.label")}: ${label}`}
      data-testid={`ship-by-${urgency}`}
      className={cn(
        "gap-1 tabular-nums",
        urgency === "overdue" && "border-destructive/50 bg-destructive/10 text-destructive",
        (urgency === "today" || urgency === "tomorrow") && "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400",
        urgency === "later" && "text-muted-foreground",
        className,
      )}
    >
      <Truck className="size-3" aria-hidden />
      {label} · {hint}
    </Badge>
  );
}

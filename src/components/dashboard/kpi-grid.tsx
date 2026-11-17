import { Card, CardContent } from "@/components/ui/card";
import { formatNumber, formatUsdCents } from "@/components/dashboard/format";
import type { ShopStats } from "@/lib/etsy/stats";

export function KpiGrid({ totals }: { totals: ShopStats["totals"] }) {
  const items = [
    { label: "Sipariş", value: formatNumber(totals.orders) },
    { label: "Gelir", value: formatUsdCents(totals.revenueCents) },
    { label: "Satılan ürün", value: formatNumber(totals.itemsSold) },
    { label: "Görüntülenme", value: formatNumber(totals.views) },
    { label: "Favori", value: formatNumber(totals.favorites) },
    { label: "Aktif ilan", value: formatNumber(totals.activeListings) },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {items.map((item) => (
        <Card key={item.label} size="sm">
          <CardContent className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{item.label}</p>
            <p className="text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">{item.value}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

import "server-only";
import Link from "next/link";
import { connection } from "next/server";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber, formatUsdCents } from "@/components/dashboard/format";
import { loadRecentSummary } from "@/lib/sales/queries";

/** Panel: yerel (senkronlanmis) siparislerden "Son 30 gun" ozeti. */
export async function SalesSummaryCard() {
  await connection();
  const { totals, meta } = await loadRecentSummary(30);
  const items = [
    { label: "Sipariş", value: formatNumber(totals.orders) },
    { label: "Ürün", value: formatNumber(totals.items) },
    { label: "Ciro", value: formatUsdCents(totals.revenueCents) },
    { label: "Tahmini net kâr", value: formatUsdCents(totals.profitCents) },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Son 30 gün</CardTitle>
        <CardDescription>
          {meta.receiptCount === 0 ? "Henüz senkronlanmış satış yok." : "Yerel olarak senkronlanmış siparişlerden tahmini özet."}
        </CardDescription>
        <CardAction>
          <Link href="/satislar" className={buttonVariants({ size: "sm" })}>
            Satışlar
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {items.map((i) => (
            <div key={i.label} className="space-y-1 rounded-lg border p-3">
              <p className="text-xs font-medium text-muted-foreground">{i.label}</p>
              <p className="text-xl font-semibold tabular-nums">{i.value}</p>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

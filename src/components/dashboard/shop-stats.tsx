import { connection } from "next/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EtsyNotice } from "@/components/dashboard/etsy-notice";
import { KpiGrid } from "@/components/dashboard/kpi-grid";
import { RevenueChart, type RevenuePoint } from "@/components/dashboard/revenue-chart";
import { TopListingsTable } from "@/components/dashboard/top-listings-table";
import { parseDays } from "@/components/dashboard/format";
import { EtsyApiError, EtsyNotConnectedError } from "@/lib/etsy";
import { getShopStats } from "@/lib/etsy/stats";

type SearchParams = Record<string, string | string[] | undefined>;

const shortDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function toDate(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

export async function ShopStats({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const days = parseDays(sp.days);

  // Istatistik her istekte taze hesaplanir (getShopStats Date.now kullanir); prerender'da uyari vermemek icin istek zamanina bagla.
  await connection();

  let stats;
  try {
    stats = await getShopStats({ days });
  } catch (err) {
    if (err instanceof EtsyNotConnectedError) {
      return (
        <EtsyNotice
          title="Etsy bağlı değil"
          description="Mağaza istatistiklerini görmek için Etsy hesabınızı bağlayın. Yerel ilanlar aşağıda görünmeye devam eder."
        />
      );
    }
    if (err instanceof EtsyApiError) {
      return (
        <EtsyNotice
          title="Etsy verileri alınamadı"
          description="Etsy API'den istatistik alınamadı. Bağlantıyı kontrol edip tekrar deneyin."
        />
      );
    }
    throw err;
  }

  const chartData: RevenuePoint[] = stats.daily.map((d) => ({
    label: shortDate.format(toDate(d.date)),
    fullLabel: longDate.format(toDate(d.date)),
    revenue: d.revenueCents / 100,
    orders: d.orders,
  }));
  const hasOrders = stats.totals.orders > 0;

  return (
    <div className="space-y-6">
      <KpiGrid totals={stats.totals} />

      <Card>
        <CardHeader>
          <CardTitle>Günlük gelir ve sipariş</CardTitle>
          <CardDescription>Gelir USD cinsinden; sipariş sayısı ipucunda gösterilir.</CardDescription>
        </CardHeader>
        <CardContent>
          {hasOrders ? (
            <RevenueChart data={chartData} />
          ) : (
            <p className="flex h-72 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
              Bu dönemde sipariş yok.
            </p>
          )}
        </CardContent>
      </Card>

      <TopListingsTable listings={stats.topListings} />
    </div>
  );
}

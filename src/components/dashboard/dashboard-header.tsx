import { PeriodSelector } from "@/components/dashboard/period-selector";
import { parseDays } from "@/components/dashboard/format";
import { getConnectionStatus } from "@/lib/etsy";

type SearchParams = Record<string, string | string[] | undefined>;

export async function DashboardHeader({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const days = parseDays(sp.days);
  const status = await getConnectionStatus();

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Panel</h1>
          {status.shopName ? <span className="text-sm text-muted-foreground">{status.shopName}</span> : null}
        </div>
        <p className="text-sm text-muted-foreground">Son {days} günün sipariş ve ilan özeti.</p>
      </div>
      <PeriodSelector days={days} />
    </div>
  );
}

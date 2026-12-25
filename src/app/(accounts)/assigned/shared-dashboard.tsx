import Link from "next/link";
import { ArrowRight, Banknote, ChartNoAxesCombined, CircleDollarSign, ChartColumn, Package, ShoppingBag, type LucideIcon } from "lucide-react";
import { formatMinor } from "@/lib/etsy/dashboard-metrics";
import { sharedRoutes } from "@/lib/team/navigation";
import { assignedReports } from "@/lib/i18n/dictionaries/assigned-reports";
import { sharedMetrics } from "@/lib/i18n/dictionaries/shared-metrics";
import { INTL_TAGS, type Locale } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import type { ShopMetrics } from "@/lib/team/reports";
import { labels, permissionName } from "@/lib/team/labels";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardHeader, CardContent, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

function Tile({ title, value, icon: Icon, note }: { title: string; value: string; icon: LucideIcon; note?: string }) {
  return <Card className="min-w-0">
    <CardContent className="flex justify-between items-start gap-2 pt-5">
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{title}</p>
        <p className="mt-1 break-words text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
        {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
      </div>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5"/></span>
    </CardContent>
  </Card>;
}

function Trend({ points, range, locale }: {
  points: NonNullable<ShopMetrics["series"]>[number]; range: ShopMetrics["range"]; locale: Locale;
}) {
  const { currency, values } = points;
  const d = sharedMetrics[locale], tag = INTL_TAGS[locale];
  const from = Date.parse(range.from), count = 1 + (Date.parse(range.to) - from) / 86400000;
  const days = Array.from({ length: count }, (_, i) => {
    const date = new Date(from + i * 86400000).toISOString().slice(0, 10);
    return { date, amount: values[date] ?? 0 };
  });
  const high = Math.max(0, ...days.map(day => day.amount));
  const low = Math.min(0, ...days.map(day => day.amount));
  const y = (n: number) => 12 + 132 * (high - n) / Math.max(1, high - low);
  const width = 600 / days.length;
  const formatter = new Intl.NumberFormat(tag, currency ? { style: "currency", currency } : {});
  const title = currency ? d.dailySales + " · " + currency : d.dailyCount;
  const format = (value: number) => formatter.format(currency ? value / 100 : value);
  return <Card className="min-w-0">
    <CardHeader><CardTitle className="text-sm">{title}</CardTitle>
      <CardDescription>{range.from} — {range.to} UTC</CardDescription>
    </CardHeader>
    <CardContent>
      <svg viewBox="0 0 620 156" role="img" aria-label={title} className="h-44 w-full">
        {[12, 78, 144].map(line => <line x1="10" x2="610" y1={line} y2={line} key={line} className="stroke-border" strokeDasharray="4 5"/>)}
        <line x1="10" x2="610" y1={y(0)} y2={y(0)} className="stroke-muted-foreground"/>
        {days.map(({ amount, date }, i) => <rect key={date} x={10 + (i + 0.12) * width}
          y={Math.min(y(amount), y(0))} width={width * 0.76} height={Math.abs(y(amount) - y(0))}
          rx={Math.min(3, width * 0.14)} className={amount < 0 ? "fill-destructive/80" : "fill-primary/80"}>
          <title>{date+" · "+format(amount)}</title>
        </rect>)}
      </svg>
      <div className="flex justify-between gap-2 text-xs tabular-nums text-muted-foreground">
        <span>{range.from}</span><span>{format(low)} – {format(high)}</span><span>{range.to}</span>
      </div>
    </CardContent>
  </Card>;
}

export async function SharedDashboard({ data, locale, sales, previewOnly=false }: { data: ShopMetrics; locale: Locale; sales: boolean; previewOnly?:boolean }) {
  const { t } = await getT();
  const d = sharedMetrics[locale], reports = assignedReports[locale], tag = INTL_TAGS[locale];
  const { access, totals, show, range, series } = data;
  const route = sales ? "/sales" : "/";
  const dates = new URLSearchParams({ from: range.from, to: range.to });
  const salesAccess = access.keys.some(k => k.startsWith("sales."));
  const dated = totals.orders !== null || show.revenue || show.cost || data.details;
  const presets = [
    ["7", t("shopDash.last7")], ["30", t("shopDash.last30")], ["90", t("shopDash.last90")],
    ["month", t("shopDash.month")], ["lastMonth", t("shopDash.lastMonth")],
  ];
  const comparison = "/?" + new URLSearchParams({ report: access.workspaceId, from: range.from, to: range.to });
  const number = new Intl.NumberFormat(tag);
  const allowed = new Set(sharedRoutes(access.keys, access.isAdmin));
  const shopTools = [
    ["/listings", labels[locale].listings], ["/new-product", labels[locale].generateListing], ["/sales", labels[locale].sales],
    ["/sections", labels[locale].sections], ["/designs", labels[locale].designs],
    ["/profiles", labels[locale].profiles], ["/mockup-templates", labels[locale].mockups],
    ["/catalog", labels[locale].resources], ["/settings", labels[locale].settings],
    ["/activity", labels[locale].activity], ["/trash", labels[locale].trash], ["/team", labels[locale].title], ["/team/online", labels[locale].onlineTeam],
  ].filter(([href]) => allowed.has(href));
  const allowReport = totals.orders !== null || totals.listings !== null || show.revenue || show.cost;
  return <>
    {dated && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3">
      <nav className="flex flex-wrap gap-1" aria-label={d.period}>
        {presets.map(([key, label]) => <Link key={key} href={route + "?p=" + key + (sales?"":"&summary="+encodeURIComponent(access.shopRecordId))} prefetch={false}
          aria-current={range.preset === key ? "page" : undefined}
          className={buttonVariants({size:"sm",variant:range.preset === key ? "default" : "ghost"})}>{label}</Link>)}
      </nav>
      <form action={route} method="get" key={dates.toString()} className="flex min-w-0 flex-wrap items-center gap-2">
        {!sales && <input type="hidden" name="summary" value={access.shopRecordId}/>}
        <Input className="w-36" type="date" required aria-label={t("shopDash.from")} name="from" defaultValue={range.from}/>
        <Input className="w-36" type="date" required aria-label={t("shopDash.to")} name="to" defaultValue={range.to}/>
        <Button variant="outline" size="sm" type="submit">{t("shopDash.apply")}</Button>
      </form>
    </div>}
    {(sales || dated || allowReport) && <div className="flex flex-wrap items-center justify-between gap-2">
      {dated && <p className="text-xs text-muted-foreground">{d.saved} · {range.from} — {range.to}</p>}
      <div className="flex flex-wrap gap-2">
        {!sales && !previewOnly && allowReport && <Link href={comparison} prefetch={false} className={buttonVariants({variant:"outline",size:"sm"})}><ChartColumn/>{d.compare}</Link>}
        {!sales && !previewOnly && salesAccess && <Link href={"/sales?" + dates} prefetch={false} className={buttonVariants({size:"sm"})}>{labels[locale].sales}<ArrowRight/></Link>}
      </div>
    </div>}
    {(totals.orders !== null || (!sales && totals.listings !== null)) && <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
      {totals.orders !== null && <Tile title={reports.orders} value={number.format(totals.orders)} icon={ShoppingBag}/>}
      {!sales && totals.listings !== null && <Tile title={reports.listings} value={number.format(totals.listings)} icon={Package}/>}
    </div>}
    {totals.amounts.map(line => <div className="space-y-2" key={line.currency}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">{line.currency}</Badge>{show.revenue && d.savedOnly}
      </div>
      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
        {show.revenue && <Tile title={reports.sales} icon={CircleDollarSign} value={formatMinor(line.revenue, line.currency, tag)}/>}
        {show.cost && <Tile title={reports.cost} icon={Banknote} value={formatMinor(line.cost, line.currency, tag)}/>}
        {show.profit && <Tile title={reports.profit} icon={ChartNoAxesCombined} value={formatMinor(line.profit, line.currency, tag)}
          note={line.cost === null ? t("shopDash.costMissing") : undefined}/>}
      </div>
    </div>)}
    {!totals.amounts.length && (show.revenue || show.cost) && <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">{d.noAmounts}</p>}
    {series === null ? <p className="text-muted-foreground">{d.shorter}</p> : !!series.length && <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,28rem),1fr))]">
      {series.map(points => <Trend key={points.currency} range={range} points={points} locale={locale}/>)}
    </div>}
    {data.work && Object.values(data.work).some(value => value !== null) && <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
      {data.work.designs !== null && <Tile title={d.folders} value={number.format(data.work.designs)} icon={Package}/>}
      {data.work.profiles !== null && <Tile title={d.profiles} value={number.format(data.work.profiles)} icon={Package}/>}
      {data.work.mockups !== null && <Tile title={labels[locale].mockups} value={number.format(data.work.mockups)} icon={Package}/>}
      {data.work.resources !== null && <Tile title={d.models} value={number.format(data.work.resources)} icon={Package}/>}
    </div>}
    {!sales && !previewOnly && !!shopTools.length && <Card>
      <CardHeader><CardTitle>{d.quick}</CardTitle></CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {shopTools.map(([href, name]) => <Link key={href} href={href} prefetch={false}
          className="flex items-center justify-between gap-2 rounded-lg border px-4 py-3 text-sm font-medium hover:bg-muted">{name}<ArrowRight className="size-4 text-muted-foreground"/></Link>)}
      </CardContent>
    </Card>}
    {!sales && !previewOnly && <details className="rounded-xl border bg-card px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">{d.access}</summary>
      <ul className="mt-3 flex flex-wrap gap-2">{access.keys.map(k => <li key={k}><Badge variant="secondary">{permissionName(labels[locale], k)}</Badge></li>)}</ul>
    </details>}
  </>;
}

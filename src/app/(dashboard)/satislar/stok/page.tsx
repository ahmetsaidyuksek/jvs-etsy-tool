import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RuleEditor, type RuleProfile } from "@/components/stock/rule-editor";
import { StockManager } from "@/components/stock/stock-manager";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n/config";
import type { TranslationKey } from "@/lib/i18n/types";
import { detectPrefixes } from "@/lib/stock/resolve";
import { loadForecast, loadMovements, loadNeeds, loadProducts, loadRuleViews } from "@/lib/stock/queries";
import { FORECAST_WEEKS, FORECAST_WINDOWS, parseForecastWeeks, parseForecastWindow } from "@/lib/stock/forecast";
import { rowToLegacyView } from "@/lib/variations/legacy";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;

const TABS = ["stock", "needs", "forecast", "movements", "mapping"] as const;
type Tab = (typeof TABS)[number];
const INTL: Record<Locale, string> = { tr: "tr-TR", en: "en-US", de: "de-DE" };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function StockContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;
  const raw = first(sp.tab);
  const tab: Tab = (TABS as readonly string[]).includes(raw ?? "") ? (raw as Tab) : "stock";
  const onlyMissing = first(sp.missing) !== "0";
  const { t, locale } = await getT();

  const header = (
    <div>
      <h1 className="text-xl font-semibold tracking-tight">{t("stock.title")}</h1>
      <p className="max-w-3xl text-sm text-muted-foreground">{t("stock.subtitle")}</p>
    </div>
  );
  const tabs = (
    <nav className="inline-flex flex-wrap gap-1 rounded-lg border p-1" data-testid="stock-tabs">
      {TABS.map((id) => (
        <Link
          key={id}
          href={id === "stock" ? "/satislar/stok" : `/satislar/stok?tab=${id}`}
          aria-current={id === tab ? "page" : undefined}
          className={buttonVariants({ variant: id === tab ? "default" : "ghost", size: "sm" })}
        >
          {t(`stock.tabs.${id}` as TranslationKey)}
        </Link>
      ))}
    </nav>
  );

  if (tab === "stock") {
    const [products, profiles] = await Promise.all([loadProducts(), prisma.listingProfile.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } })]);
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        <StockManager products={products} profiles={profiles} />
      </div>
    );
  }

  if (tab === "needs") {
    const [{ needs, unmatched }, products] = await Promise.all([loadNeeds(), prisma.blankProduct.findMany({ select: { id: true, name: true } })]);
    const name = new Map(products.map((p) => [p.id, p.name]));
    const rows = onlyMissing ? needs.filter((n) => n.toOrder > 0 || n.missing > 0) : needs;
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        {unmatched > 0 && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{t("stock.needs.unmatched", { count: unmatched })}</p>}
        <Card>
          <CardHeader>
            <CardTitle>{t("stock.needs.title")}</CardTitle>
            <CardDescription>{t("stock.needs.description")}</CardDescription>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Link href="/satislar/stok?tab=needs" className={buttonVariants({ variant: onlyMissing ? "default" : "ghost", size: "sm" })}>
                {t("stock.needs.onlyMissing")}
              </Link>
              <Link href="/satislar/stok?tab=needs&missing=0" className={buttonVariants({ variant: onlyMissing ? "ghost" : "default", size: "sm" })}>
                {t("stock.needs.all")}
              </Link>
              <a href="/api/stock/supplier-order" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "ml-auto")} data-testid="supplier-export">
                <Download className="size-4" />
                {t("stock.needs.export")}
              </a>
            </div>
          </CardHeader>
          <CardContent>
            {rows.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{needs.length === 0 ? t("stock.needs.noneAtAll") : t("stock.needs.empty")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("stock.needs.product")}</TableHead>
                    <TableHead>{t("stock.needs.color")}</TableHead>
                    <TableHead>{t("stock.needs.size")}</TableHead>
                    <TableHead className="text-right">{t("stock.needs.needed")}</TableHead>
                    <TableHead className="text-right">{t("stock.needs.inStock")}</TableHead>
                    <TableHead className="text-right">{t("stock.needs.missing")}</TableHead>
                    <TableHead className="text-right">{t("stock.needs.toOrder")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((n) => (
                    <TableRow key={`${n.productId}|${n.color}|${n.size}`}>
                      <TableCell className="font-medium">{name.get(n.productId) ?? n.productId}</TableCell>
                      <TableCell>{n.color}</TableCell>
                      <TableCell>{n.size}</TableCell>
                      <TableCell className="text-right tabular-nums">{n.needed}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", n.inStock < 0 && "text-destructive")}>{n.inStock}</TableCell>
                      <TableCell className="text-right tabular-nums">{n.missing > 0 ? <Badge variant="outline" className="border-destructive/40 text-destructive">{n.missing}</Badge> : 0}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{n.toOrder}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (tab === "forecast") {
    const days = parseForecastWindow(first(sp.days));
    const weeks = parseForecastWeeks(first(sp.weeks));
    const data = await loadForecast(days, weeks);
    const name = new Map(data.products.map((p) => [p.id, p.name]));
    const href = (d: number, w: number) => `/satislar/stok?tab=forecast&days=${d}&weeks=${w}`;
    const num = new Intl.NumberFormat(INTL[locale], { maximumFractionDigits: 1 });
    const file = (format: "xlsx" | "csv") => `/api/stock/forecast?days=${days}&weeks=${weeks}&format=${format}`;
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        {data.unmatchedLines > 0 && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{t("forecast.unmatched", { count: data.unmatchedLines })}</p>}
        {data.effectiveDays < days && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{t("forecast.shortHistory", { days: data.effectiveDays })}</p>}
        <Card>
          <CardHeader>
            <CardTitle>{t("forecast.title")}</CardTitle>
            <CardDescription>{t("forecast.description")}</CardDescription>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-sm" data-testid="forecast-controls">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">{t("forecast.window")}</span>
                {FORECAST_WINDOWS.map((d) => (
                  <Link key={d} href={href(d, weeks)} aria-current={d === days ? "page" : undefined} className={buttonVariants({ variant: d === days ? "default" : "ghost", size: "sm" })}>
                    {t("forecast.days", { count: d })}
                  </Link>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">{t("forecast.weeks")}</span>
                {FORECAST_WEEKS.map((w) => (
                  <Link key={w} href={href(days, w)} aria-current={w === weeks ? "page" : undefined} className={buttonVariants({ variant: w === weeks ? "default" : "ghost", size: "sm" })}>
                    {t("forecast.weeksValue", { count: w })}
                  </Link>
                ))}
              </div>
              <div className="ml-auto flex gap-2">
                <a href={file("xlsx")} className={buttonVariants({ variant: "outline", size: "sm" })} data-testid="forecast-export-xlsx">
                  <Download className="size-4" />
                  {t("forecast.exportXlsx")}
                </a>
                <a href={file("csv")} className={buttonVariants({ variant: "outline", size: "sm" })} data-testid="forecast-export-csv">
                  <Download className="size-4" />
                  {t("forecast.exportCsv")}
                </a>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.rows.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("forecast.empty")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("forecast.cols.product")}</TableHead>
                    <TableHead>{t("forecast.cols.color")}</TableHead>
                    <TableHead>{t("forecast.cols.size")}</TableHead>
                    <TableHead className="text-right">{t("forecast.cols.sold")}</TableHead>
                    <TableHead className="text-right">{t("forecast.cols.perWeek")}</TableHead>
                    <TableHead className="text-right">{t("forecast.cols.inStock")}</TableHead>
                    <TableHead className="text-right">{t("forecast.cols.open")}</TableHead>
                    <TableHead className="text-right">{t("forecast.cols.cover")}</TableHead>
                    <TableHead className="text-right">{t("forecast.cols.suggested")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.map((r) => (
                    <TableRow key={`${r.productId}|${r.color}|${r.size}`}>
                      <TableCell className="font-medium">{name.get(r.productId) ?? r.productId}</TableCell>
                      <TableCell>{r.color}</TableCell>
                      <TableCell>{r.size}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.sold}</TableCell>
                      <TableCell className="text-right tabular-nums">{num.format(r.perWeek)}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", r.inStock < 0 && "text-destructive")}>{r.inStock}</TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">{r.openNeeded || "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Badge
                          variant="outline"
                          className={cn(r.daysOfCover < 7 && "border-destructive/40 text-destructive", r.daysOfCover >= 7 && r.daysOfCover < 21 && "border-amber-500/50 text-amber-700 dark:text-amber-400")}
                        >
                          {num.format(r.daysOfCover)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{r.suggested}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <p className="text-xs text-muted-foreground">{t("forecast.notShown")}</p>
            <p className="text-xs text-muted-foreground">{t("forecast.formula")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (tab === "movements") {
    const moves = await loadMovements(200);
    const fmt = new Intl.DateTimeFormat(INTL[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" });
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        <Card>
          <CardHeader>
            <CardTitle>{t("stock.movements.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            {moves.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("stock.movements.empty")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("stock.movements.time")}</TableHead>
                    <TableHead>{t("stock.movements.product")}</TableHead>
                    <TableHead>{t("stock.movements.variant")}</TableHead>
                    <TableHead className="text-right">{t("stock.movements.change")}</TableHead>
                    <TableHead>{t("stock.movements.reason")}</TableHead>
                    <TableHead>{t("stock.movements.order")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {moves.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap">{fmt.format(m.at)}</TableCell>
                      <TableCell>{m.product}</TableCell>
                      <TableCell>
                        {m.color} / {m.size}
                      </TableCell>
                      <TableCell className={cn("text-right font-medium tabular-nums", m.delta < 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-400")}>{m.delta > 0 ? `+${m.delta}` : m.delta}</TableCell>
                      <TableCell>
                        {t(`stock.movements.reasons.${m.reason}` as TranslationKey)}
                        {m.note === "revert" ? ` (${t("stock.movements.revert")})` : m.note ? ` · ${m.note}` : ""}
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">{m.transactionId ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // mapping
  const [profileRows, products, rules] = await Promise.all([
    prisma.listingProfile.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.blankProduct.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    loadRuleViews(),
  ]);
  const profiles: RuleProfile[] = profileRows.map((p) => {
    const legacy = rowToLegacyView(p);
    const sizes = legacy.sizes.map((s) => s.value);
    return { id: p.id, name: p.name, sizes, colors: legacy.colors.map((c) => c.value), prefixes: detectPrefixes(sizes) };
  });
  return (
    <div className="space-y-6">
      {header}
      {tabs}
      <h2 className="text-lg font-semibold tracking-tight">{t("stock.mapping.title")}</h2>
      <RuleEditor profiles={profiles} products={products} rules={rules} />
    </div>
  );
}

export default function StockPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1600px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <StockContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

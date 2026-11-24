import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber, formatUsdCents } from "@/components/dashboard/format";
import { PrintedCheckbox } from "@/components/sales/printed-checkbox";
import { ShipByBadge } from "@/components/sales/ship-by-badge";
import { SalesChart, type SalesPoint } from "@/components/sales/sales-chart";
import { SyncSalesButton } from "@/components/sales/sync-sales-button";
import { requireSession } from "@/lib/auth";
import { loadRealFees } from "@/lib/ledger/queries";
import { INTL_TAGS } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import { getFeeConfig } from "@/lib/settings";
import {
  DIMENSIONS,
  GROUPS,
  RANGE_PRESETS,
  breakdown,
  buildSeries,
  dayKey,
  parseBreakdownSort,
  parseDimension,
  variationNames,
  parseGroup,
  resolveRange,
  summarize,
  UNKNOWN_LABEL,
  type Group,
} from "@/lib/sales/aggregate";
import { currentTimeMs, loadOpenItems, loadOrders, loadSalesMeta, loadUnsold, parsePrintFilter, PRINT_FILTERS } from "@/lib/sales/queries";
import { UNSOLD_WINDOWS, parseUnsoldDays } from "@/lib/sales/unsold";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;

const VIEW_IDS = ["ciro", "top", "siparis", "satmayan"] as const;
type ViewId = (typeof VIEW_IDS)[number];

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function buildHref(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
  const s = qs.toString();
  return s ? `/satislar?${s}` : "/satislar";
}

function Pills<T extends string>({ items, active, hrefFor }: { items: readonly { id: T; label: string }[]; active: T; hrefFor: (id: T) => string }) {
  return (
    <nav className="inline-flex flex-wrap gap-1 rounded-lg border p-1">
      {items.map((it) => (
        <Link
          key={it.id}
          href={hrefFor(it.id)}
          aria-current={it.id === active ? "page" : undefined}
          className={buttonVariants({ variant: it.id === active ? "default" : "ghost", size: "sm" })}
        >
          {it.label}
        </Link>
      ))}
    </nav>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "negative" }) {
  return (
    <Card size="sm">
      <CardContent className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className={cn("text-xl font-semibold tabular-nums tracking-tight", tone === "negative" && "text-destructive")}>{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function labelOf(key: string, group: Group, intl: string, weekOf: (date: string) => string): string {
  if (group === "month") return key;
  const d = new Date(`${key}T00:00:00Z`);
  const s = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
  return group === "week" ? weekOf(s) : s;
}

async function SalesContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  // Veritabani ve saat her istekte okunur.
  await connection();
  await requireSession();
  const { t, locale } = await getT();
  const intl = INTL_TAGS[locale];
  const dateFmt = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const dateTimeFmt = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  const num = (n: number) => formatNumber(n, intl);
  const VIEWS = VIEW_IDS.map((id) => ({ id, label: t(`sales.views.${id}`) }));
  const GROUP_LABELS: Record<Group, string> = { day: t("sales.groups.day"), week: t("sales.groups.week"), month: t("sales.groups.month") };
  const dimensionLabel = (d: string) => (d.startsWith("var:") ? d.slice(4) : t(`sales.dims.${d as "sku"}`));
  const sp = await searchParams;
  const get = (k: string) => first(sp[k]);
  const view: ViewId = VIEWS.some((v) => v.id === get("view")) ? (get("view") as ViewId) : "ciro";
  const now = currentTimeMs();
  const meta = await loadSalesMeta();

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("sales.title")}</h1>
        <p className="text-sm text-muted-foreground">
          {meta.lastSyncAt ? t("sales.lastSync", { date: dateTimeFmt.format(meta.lastSyncAt), count: num(meta.receiptCount) }) : t("sales.notSynced")} {t("sales.readOnlyNote")}
        </p>
      </div>
      <SyncSalesButton />
    </div>
  );

  if (meta.receiptCount === 0) {
    return (
      <div className="space-y-6">
        {header}
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {t("sales.empty")}
        </p>
      </div>
    );
  }

  const keep = {
    range: get("range"),
    from: get("from"),
    to: get("to"),
    group: get("group"),
    dim: get("dim"),
    sort: get("sort"),
    print: get("print"),
    unsold: get("unsold"),
  };
  const tabs = (
    <Pills items={VIEWS} active={view} hrefFor={(id) => buildHref({ ...keep, view: id })} />
  );

  if (view === "siparis") {
    const filter = parsePrintFilter(get("print"));
    const items = await loadOpenItems(filter);
    const totalQty = items.reduce((s, i) => s + i.quantity, 0);
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        <Card>
          <CardHeader>
            <CardTitle>{t("sales.openOrdersTitle")}</CardTitle>
            <CardDescription>{t("sales.openOrdersDesc", { items: num(items.length), qty: num(totalQty) })}</CardDescription>
            <div className="pt-2">
              <Pills
                items={PRINT_FILTERS.map((id) => ({ id, label: t(`sales.print.${id}`) }))}
                active={filter}
                hrefFor={(id) => buildHref({ view: "siparis", print: id })}
              />
            </div>
          </CardHeader>
          <CardContent>
            {items.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("sales.noItems")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">{t("sales.cols.printed")}</TableHead>
                    <TableHead>{t("sales.cols.date")}</TableHead>
                    <TableHead>{t("sales.cols.shipBy")}</TableHead>
                    <TableHead>{t("sales.cols.order")}</TableHead>
                    <TableHead>{t("sales.cols.sku")}</TableHead>
                    <TableHead>{t("sales.cols.design")}</TableHead>
                    <TableHead>{t("sales.cols.profile")}</TableHead>
                    <TableHead>{t("sales.cols.color")}</TableHead>
                    <TableHead>{t("sales.cols.size")}</TableHead>
                    <TableHead className="text-right">{t("sales.cols.qty")}</TableHead>
                    <TableHead>{t("sales.cols.personalization")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((i) => (
                    <TableRow key={i.transactionId} className={i.printed ? "text-muted-foreground" : undefined}>
                      <TableCell>
                        <PrintedCheckbox transactionId={i.transactionId} printed={i.printed} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{dateFmt.format(i.createdAt)}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        <ShipByBadge shipBy={i.shipBy?.toISOString() ?? null} nowMs={now} />
                      </TableCell>
                      <TableCell>
                        <a
                          href={`https://www.etsy.com/your/orders/sold?order_id=${encodeURIComponent(i.receiptId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 tabular-nums hover:underline"
                        >
                          {i.receiptId}
                          <ExternalLink className="size-3" aria-hidden />
                        </a>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{i.skuCode ?? (i.sku || "—")}</TableCell>
                      <TableCell>{i.designNumber ?? "—"}</TableCell>
                      <TableCell>{i.profileName ?? "—"}</TableCell>
                      <TableCell>{i.color ?? "—"}</TableCell>
                      <TableCell>{i.size ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{i.quantity}</TableCell>
                      <TableCell className="max-w-64 whitespace-normal break-words">{i.personalization ?? "—"}</TableCell>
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

  if (view === "satmayan") {
    const days = parseUnsoldDays(get("unsold"));
    const { listings, skus } = await loadUnsold(days, now);
    const coverageShort = meta.firstReceiptAt != null && now - meta.firstReceiptAt.getTime() < days * 86_400_000 * 0.9;
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        <Pills
          items={UNSOLD_WINDOWS.map((d) => ({ id: String(d), label: t("sales.days", { count: d }) }))}
          active={String(days)}
          hrefFor={(id) => buildHref({ view: "satmayan", unsold: id })}
        />
        {coverageShort && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            {t("sales.coverageShort", { date: dateFmt.format(meta.firstReceiptAt!) })}
          </p>
        )}
        <Card>
          <CardHeader>
            <CardTitle>{t("sales.unsoldSkusTitle", { days, count: num(skus.length) })}</CardTitle>
            <CardDescription>{t("sales.unsoldSkusDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            {skus.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("sales.none")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("sales.cols.sku")}</TableHead>
                    <TableHead>{t("sales.cols.section")}</TableHead>
                    <TableHead className="text-right">{t("sales.cols.activeListings")}</TableHead>
                    <TableHead className="text-right">{t("sales.cols.ageDays")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {skus.map((s) => (
                    <TableRow key={s.skuCode}>
                      <TableCell className="font-medium">{s.skuCode}</TableCell>
                      <TableCell>{s.sectionName ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.listingCount}</TableCell>
                      <TableCell className="text-right tabular-nums">{num(s.ageDays)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("sales.unsoldListingsTitle", { count: num(listings.length) })}</CardTitle>
            <CardDescription>{t("sales.unsoldListingsDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            {listings.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("sales.none")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("sales.cols.listing")}</TableHead>
                    <TableHead>{t("sales.cols.sku")}</TableHead>
                    <TableHead>{t("sales.cols.section")}</TableHead>
                    <TableHead className="text-right">{t("sales.cols.ageDays")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {listings.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="max-w-96 whitespace-normal">
                        <Link href={`/listings/${l.id}`} className="hover:underline">
                          {l.title}
                        </Link>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{l.sku ?? l.skuCode ?? "—"}</TableCell>
                      <TableCell>{l.sectionName ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {num(l.ageDays)}
                        {l.ageDays < days && (
                          <Badge variant="secondary" className="ml-2">
                            {t("sales.newBadge")}
                          </Badge>
                        )}
                      </TableCell>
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

  // ciro + top: tarih araligi
  const range = resolveRange({ range: get("range"), from: get("from"), to: get("to") }, now);
  const group = parseGroup(get("group"));
  const [orders, fees, realFees] = await Promise.all([loadOrders(range.fromMs, range.toMs), getFeeConfig(), loadRealFees(range.fromMs, range.toMs, now)]);

  const rangeItems = [
    ...RANGE_PRESETS.map((d) => ({ id: String(d), label: t("sales.days", { count: d }) })),
    { id: "custom", label: t("sales.custom") },
  ];
  const activeRange = range.preset ? String(range.preset) : "custom";
  const rangeBar = (
    <div className="flex flex-wrap items-end gap-3">
      <Pills items={rangeItems} active={activeRange} hrefFor={(id) => buildHref({ ...keep, view, range: id === "custom" ? "custom" : id, from: id === "custom" ? dayKey(range.fromMs) : undefined, to: id === "custom" ? dayKey(range.toMs - 86_400_000) : undefined })} />
      <form action="/satislar" className="flex flex-wrap items-end gap-2 text-sm">
        <input type="hidden" name="view" value={view} />
        <input type="hidden" name="range" value="custom" />
        {keep.group && <input type="hidden" name="group" value={keep.group} />}
        {keep.dim && <input type="hidden" name="dim" value={keep.dim} />}
        {keep.sort && <input type="hidden" name="sort" value={keep.sort} />}
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("sales.from")}
          <input type="date" name="from" defaultValue={dayKey(range.fromMs)} className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("sales.to")}
          <input type="date" name="to" defaultValue={dayKey(range.toMs - 86_400_000)} className="h-8 rounded-md border bg-background px-2 text-sm text-foreground" />
        </label>
        <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>
          {t("sales.apply")}
        </button>
      </form>
    </div>
  );

  if (view === "top") {
    const dim = parseDimension(get("dim"));
    const sort = parseBreakdownSort(get("sort"));
    const rows = breakdown(orders, dim, sort);
    const sortLink = (s: "quantity" | "revenue") => buildHref({ ...keep, view: "top", dim, sort: s });
    return (
      <div className="space-y-6">
        {header}
        {tabs}
        {rangeBar}
        <Pills
          items={[
            ...DIMENSIONS.map((d) => ({ id: d as string, label: dimensionLabel(d) })),
            ...variationNames(orders)
              .filter((n) => !["color", "size", "renk", "beden"].includes(n.toLowerCase()))
              .map((n) => ({ id: `var:${n}`, label: n })),
          ]}
          active={dim}
          hrefFor={(id) => buildHref({ ...keep, view: "top", dim: id })}
        />
        <Card>
          <CardHeader>
            <CardTitle>{t("sales.topTitle", { dim: dimensionLabel(dim) })}</CardTitle>
            <CardDescription>{t("sales.topDesc", { from: dateFmt.format(new Date(range.fromMs)), to: dateFmt.format(new Date(range.toMs - 1)) })}</CardDescription>
          </CardHeader>
          <CardContent>
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("sales.noSalesRange")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{dimensionLabel(dim)}</TableHead>
                    <TableHead className="text-right">
                      <Link href={sortLink("quantity")} className={cn("hover:underline", sort === "quantity" && "font-semibold text-foreground")}>
                        {t("sales.quantity")} {sort === "quantity" ? "↓" : ""}
                      </Link>
                    </TableHead>
                    <TableHead className="text-right">
                      <Link href={sortLink("revenue")} className={cn("hover:underline", sort === "revenue" && "font-semibold text-foreground")}>
                        {t("sales.revenue")} {sort === "revenue" ? "↓" : ""}
                      </Link>
                    </TableHead>
                    <TableHead className="text-right">{t("sales.orders")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.slice(0, 200).map((r) => (
                    <TableRow key={r.key}>
                      <TableCell className="font-medium">{r.key === UNKNOWN_LABEL ? t("sales.unknown") : r.key}</TableCell>
                      <TableCell className="text-right tabular-nums">{num(r.quantity)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatUsdCents(r.revenueCents)}</TableCell>
                      <TableCell className="text-right tabular-nums">{num(r.orders)}</TableCell>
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

  const totals = summarize(orders, fees);
  const series = buildSeries(orders, range, group, fees);
  const chart: SalesPoint[] = series.map((p) => ({
    label: labelOf(p.key, group, intl, (date) => t("sales.weekOf", { date })),
    revenue: p.revenueCents / 100,
    profit: p.profitCents / 100,
    orders: p.orders,
  }));
  const margin = totals.revenueCents > 0 ? (totals.profitCents / totals.revenueCents) * 100 : 0;

  return (
    <div className="space-y-6">
      {header}
      {tabs}
      {rangeBar}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label={t("sales.stats.orders")} value={num(totals.orders)} />
        <Stat label={t("sales.stats.items")} value={num(totals.items)} />
        <Stat label={t("sales.stats.revenue")} value={formatUsdCents(totals.revenueCents)} hint={t("sales.stats.revenueHint")} />
        <Stat label={realFees ? t("ledger.profit.estimated") : t("sales.stats.fees")} value={formatUsdCents(totals.feesCents)} hint={realFees ? t("ledger.profit.estimatedHint") : t("sales.stats.feesHint")} />
        {realFees && <Stat label={t("ledger.profit.realFees")} value={formatUsdCents(realFees.feesCents)} hint={t("ledger.profit.realFeesHint")} />}
        <Stat
          label={t("sales.stats.cost")}
          value={formatUsdCents(totals.costCents)}
          hint={totals.unknownCostItems > 0 ? t("sales.stats.costUnknown", { count: num(totals.unknownCostItems) }) : undefined}
        />
        <Stat
          label={t("sales.stats.profit")}
          value={formatUsdCents(totals.profitCents)}
          hint={t("sales.stats.margin", { pct: margin.toFixed(1) })}
          tone={totals.profitCents < 0 ? "negative" : undefined}
        />
      </div>
      {totals.unknownCostItems > 0 && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {t("sales.unknownCostNote", { count: num(totals.unknownCostItems) })}
        </p>
      )}
      <Card>
        <CardHeader>
          <CardTitle>{t("sales.chartTitle")}</CardTitle>
          <div className="pt-2">
            <Pills
              items={GROUPS.map((g) => ({ id: g, label: GROUP_LABELS[g] }))}
              active={group}
              hrefFor={(id) => buildHref({ ...keep, view: "ciro", group: id })}
            />
          </div>
        </CardHeader>
        <CardContent>
          <SalesChart data={chart} />
        </CardContent>
      </Card>
    </div>
  );
}

function SalesSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

export default function SalesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px]">
      <Suspense fallback={<SalesSkeleton />}>
        <SalesContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

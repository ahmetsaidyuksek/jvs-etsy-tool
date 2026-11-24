import { connection } from "next/server";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber, formatUsdCents } from "@/components/dashboard/format";
import { LedgerTypeSelect } from "@/components/money/ledger-type-select";
import { SyncLedgerButton } from "@/components/money/sync-buttons";
import { requireSession } from "@/lib/auth";
import { INTL_TAGS } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import { LEDGER_CATEGORIES, classifyEntry, heuristicCategory, isLedgerCategory, tupleKey, type LedgerCategory } from "@/lib/ledger/classify";
import { isMonthKey, lastMonths, monthKey, monthRangeMs, monthlyTable, netOf, totalsByCategory } from "@/lib/ledger/aggregate";
import { loadLedgerMeta, loadLedgerRows, loadOverrides, loadTupleGroups } from "@/lib/ledger/queries";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const fieldClass = "h-8 rounded-md border bg-background px-2 text-sm text-foreground";
const ENTRY_LIMIT = 300;

function Money({ cents, className }: { cents: number; className?: string }) {
  return <span className={cn("tabular-nums", cents < 0 && "text-destructive", className)}>{formatUsdCents(cents)}</span>;
}

async function LedgerContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const { t, locale } = await getT();
  const intl = INTL_TAGS[locale];
  const sp = await searchParams;
  const nowMonth = monthKey(new Date());
  const monthRaw = first(sp.month);
  const month = isMonthKey(monthRaw) ? monthRaw : nowMonth;
  const catRaw = first(sp.cat);
  const cat: LedgerCategory | null = isLedgerCategory(catRaw) ? catRaw : null;
  const catLabel = (c: string) => t(`ledger.categories.${c}` as TranslationKey);
  const dateTimeFmt = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
  const dayFmt = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Istanbul" });

  const meta = await loadLedgerMeta();
  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">{t("ledger.title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("ledger.subtitle")}</p>
        <p className="text-sm font-medium">{t("ledger.readNote")}</p>
        <p className="text-xs text-muted-foreground">{meta.lastSyncAt ? t("ledger.lastSync", { date: dateTimeFmt.format(meta.lastSyncAt), count: formatNumber(meta.count, intl) }) : t("ledger.notSynced")}</p>
      </div>
      <SyncLedgerButton />
    </div>
  );
  if (meta.count === 0) {
    return (
      <div className="space-y-6">
        {header}
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t("ledger.empty")}</p>
      </div>
    );
  }

  const months = lastMonths(nowMonth, 12);
  const selectable = months.includes(month) ? months : [...months, month];
  const { fromMs, toMs } = monthRangeMs(month);
  const yearStart = monthRangeMs(months[0]).fromMs;
  const [overrides, yearRows, monthRows, groups] = await Promise.all([
    loadOverrides(),
    loadLedgerRows(yearStart, monthRangeMs(nowMonth).toMs),
    loadLedgerRows(fromMs, toMs),
    loadTupleGroups(),
  ]);
  const table = monthlyTable(yearRows, overrides, months);
  const totals = totalsByCategory(monthRows, overrides);
  const entries = monthRows.map((r) => ({ ...r, category: classifyEntry(r, overrides) })).filter((r) => !cat || r.category === cat);
  const monthLabel = (m: string) => new Intl.DateTimeFormat(intl, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));

  return (
    <div className="space-y-6">
      {header}

      <form action="/satislar/hesap" className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("ledger.month")}
          <select name="month" defaultValue={month} className={fieldClass}>
            {[...selectable].reverse().map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("ledger.filterCategory")}
          <select name="cat" defaultValue={cat ?? ""} className={fieldClass}>
            <option value="">{t("ledger.filterAll")}</option>
            {LEDGER_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {catLabel(c)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>
          {t("ledger.show")}
        </button>
      </form>

      <section className="space-y-2" aria-label={t("ledger.totalsTitle", { month: monthLabel(month) })}>
        <h2 className="text-sm font-medium text-muted-foreground">{t("ledger.totalsTitle", { month: monthLabel(month) })}</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {LEDGER_CATEGORIES.map((c) => (
            <Card key={c} size="sm">
              <CardContent className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">{catLabel(c)}</p>
                <p className="text-xl font-semibold tracking-tight">
                  <Money cents={totals[c]} />
                </p>
              </CardContent>
            </Card>
          ))}
          <Card size="sm">
            <CardContent className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">{t("ledger.totalsNet")}</p>
              <p className="text-xl font-semibold tracking-tight">
                <Money cents={netOf(totals)} />
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{t("ledger.monthlyTitle")}</CardTitle>
          <CardDescription>{t("ledger.monthlyDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("ledger.cols.month")}</TableHead>
                <TableHead className="text-right">{t("ledger.cols.sales")}</TableHead>
                <TableHead className="text-right">{t("ledger.cols.fees")}</TableHead>
                <TableHead className="text-right">{t("ledger.cols.marketing")}</TableHead>
                <TableHead className="text-right">{t("ledger.cols.refunds")}</TableHead>
                <TableHead className="text-right">{t("ledger.cols.labels")}</TableHead>
                <TableHead className="text-right">{t("ledger.taxOther")}</TableHead>
                <TableHead className="text-right">{t("ledger.cols.net")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...table].reverse().map((r) => (
                <TableRow key={r.month}>
                  <TableCell className="whitespace-nowrap font-medium">{monthLabel(r.month)}</TableCell>
                  <TableCell className="text-right">
                    <Money cents={r.totals.sale} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money cents={r.totals.etsy_fee} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money cents={r.totals.marketing} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money cents={r.totals.refund} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money cents={r.totals.shipping_label} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money cents={r.totals.tax + r.totals.other} />
                  </TableCell>
                  <TableCell className="text-right font-semibold">
                    <Money cents={r.net} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("ledger.entriesTitle", { month: monthLabel(month) })}</CardTitle>
          <CardDescription>{t("ledger.entriesShown", { shown: Math.min(entries.length, ENTRY_LIMIT), total: entries.length })}</CardDescription>
        </CardHeader>
        <CardContent>
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("ledger.noEntries")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("ledger.cols.date")}</TableHead>
                  <TableHead>{t("ledger.cols.category")}</TableHead>
                  <TableHead>{t("ledger.cols.type")}</TableHead>
                  <TableHead>{t("ledger.cols.description")}</TableHead>
                  <TableHead className="text-right">{t("ledger.cols.amount")}</TableHead>
                  <TableHead className="text-right">{t("ledger.cols.balance")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.slice(0, ENTRY_LIMIT).map((e) => (
                  <TableRow key={e.entryId}>
                    <TableCell className="whitespace-nowrap">{dateTimeFmt.format(e.createdAt)}</TableCell>
                    <TableCell className="whitespace-nowrap">{catLabel(e.category)}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{[e.ledgerType, e.referenceType].filter(Boolean).join(" / ") || "—"}</TableCell>
                    <TableCell className="max-w-96 whitespace-normal break-words">{e.description || "—"}</TableCell>
                    <TableCell className="text-right">
                      <Money cents={e.amountCents} />
                    </TableCell>
                    <TableCell className="text-right">{e.balanceCents === null ? "—" : <Money cents={e.balanceCents} className="text-muted-foreground" />}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <p className="pt-3 text-xs text-muted-foreground">
            {meta.firstAt ? `${dayFmt.format(meta.firstAt)} – ${meta.lastAt ? dayFmt.format(meta.lastAt) : ""}` : ""}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("ledger.typesTitle")}</CardTitle>
          <CardDescription className="max-w-3xl">{t("ledger.typesDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("ledger.cols.type")}</TableHead>
                <TableHead>{t("ledger.cols.reference")}</TableHead>
                <TableHead>{t("ledger.cols.description")}</TableHead>
                <TableHead className="text-right">{t("ledger.cols.count")}</TableHead>
                <TableHead className="text-right">{t("ledger.cols.sum")}</TableHead>
                <TableHead>{t("ledger.cols.category")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((g) => (
                <TableRow key={g.key}>
                  <TableCell className="whitespace-nowrap">{g.ledgerType || "—"}</TableCell>
                  <TableCell className="whitespace-nowrap">{g.referenceType || "—"}</TableCell>
                  <TableCell className="max-w-80 whitespace-normal break-words text-muted-foreground">{g.description || "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(g.count, intl)}</TableCell>
                  <TableCell className="text-right">
                    <Money cents={g.sumCents} />
                  </TableCell>
                  <TableCell>
                    <LedgerTypeSelect typeKey={tupleKey(g)} value={overrides[g.key] ?? "auto"} auto={heuristicCategory(g)} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LedgerPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <LedgerContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

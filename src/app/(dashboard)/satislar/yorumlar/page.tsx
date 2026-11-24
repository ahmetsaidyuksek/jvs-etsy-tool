import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/components/dashboard/format";
import { MarkAllLowSeenButton, SeenButton } from "@/components/money/review-seen";
import { SyncReviewsButton } from "@/components/money/sync-buttons";
import { requireSession } from "@/lib/auth";
import { INTL_TAGS } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";
import { LOW_RATING_MAX, reviewBreakdown, reviewStats, type BreakdownRow, type ReviewDimension } from "@/lib/reviews/aggregate";
import { loadReviewMeta, loadReviews } from "@/lib/reviews/queries";
import { currentTimeMs } from "@/lib/sales/queries";

type SearchParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const fieldClass = "h-8 rounded-md border bg-background px-2 text-sm text-foreground";
const PERIODS = ["30", "90", "365", "all"] as const;
const LIST_LIMIT = 200;
const DAY_MS = 86_400_000;

function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${n}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={i <= n ? "size-3.5 fill-amber-400 text-amber-400" : "size-3.5 text-muted-foreground/40"} aria-hidden />
      ))}
    </span>
  );
}

function BreakdownCard({ title, rows, t, intl }: { title: string; rows: BreakdownRow[]; t: (k: TranslationKey) => string; intl: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("reviews.breakdown.name")}</TableHead>
              <TableHead className="text-right">{t("reviews.breakdown.count")}</TableHead>
              <TableHead className="text-right">{t("reviews.breakdown.average")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.slice(0, 30).map((r) => (
              <TableRow key={r.key}>
                <TableCell className="font-medium">{r.key}</TableCell>
                <TableCell className="text-right tabular-nums">{formatNumber(r.count, intl)}</TableCell>
                <TableCell className="text-right tabular-nums">{r.average.toFixed(2)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

async function ReviewsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const { t, locale } = await getT();
  const intl = INTL_TAGS[locale];
  const sp = await searchParams;
  const ratingRaw = first(sp.rating) ?? "";
  const rating = ratingRaw === "low" ? "low" : /^[1-5]$/.test(ratingRaw) ? Number(ratingRaw) : null;
  const periodRaw = first(sp.period) ?? "all";
  const period = (PERIODS as readonly string[]).includes(periodRaw) ? periodRaw : "all";
  const hasText = first(sp.text) === "1";
  const unseen = first(sp.unseen) === "1";
  const dateTimeFmt = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
  const dateFmt = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Istanbul" });

  const meta = await loadReviewMeta();
  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">{t("reviews.title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("reviews.subtitle")}</p>
        <p className="text-sm font-medium">{t("reviews.readNote")}</p>
        <p className="text-xs text-muted-foreground">{meta.lastSyncAt ? t("reviews.lastSync", { date: dateTimeFmt.format(meta.lastSyncAt), count: formatNumber(meta.count, intl) }) : t("reviews.notSynced")}</p>
      </div>
      <SyncReviewsButton />
    </div>
  );
  if (meta.count === 0) {
    return (
      <div className="space-y-6">
        {header}
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t("reviews.empty")}</p>
      </div>
    );
  }

  const nowMs = currentTimeMs();
  const inPeriod = await loadReviews(period === "all" ? null : nowMs - Number(period) * DAY_MS);
  const stats = reviewStats(inPeriod.map((r) => r.rating));
  const listed = inPeriod.filter(
    (r) => (rating === null || (rating === "low" ? r.rating <= LOW_RATING_MAX : r.rating === rating)) && (!hasText || r.text.length > 0) && (!unseen || r.seenAt === null),
  );
  const dims: ReviewDimension[] = ["profile", "sku", "color"];
  const breakdowns = dims.map((d) => ({ d, rows: reviewBreakdown(inPeriod, d) }));
  const maxBar = Math.max(1, ...stats.distribution);
  const lowUnseen = inPeriod.some((r) => r.rating <= LOW_RATING_MAX && r.seenAt === null);

  return (
    <div className="space-y-6">
      {header}

      <form action="/satislar/yorumlar" className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("reviews.filters.rating")}
          <select name="rating" defaultValue={ratingRaw} className={fieldClass}>
            <option value="">{t("reviews.filters.all")}</option>
            <option value="low">{t("reviews.filters.low")}</option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {t("reviews.stars", { count: n })}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("reviews.filters.period")}
          <select name="period" defaultValue={period} className={fieldClass}>
            {PERIODS.map((p) => (
              <option key={p} value={p}>
                {p === "all" ? t("reviews.filters.allTime") : t("reviews.filters.days", { count: p })}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" name="text" value="1" defaultChecked={hasText} />
          {t("reviews.filters.hasText")}
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" name="unseen" value="1" defaultChecked={unseen} />
          {t("reviews.filters.unseen")}
        </label>
        <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>
          {t("reviews.filters.apply")}
        </button>
        {lowUnseen && <MarkAllLowSeenButton />}
      </form>

      <div className="grid gap-3 md:grid-cols-[minmax(0,14rem)_1fr]">
        <Card size="sm">
          <CardContent className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{t("reviews.average")}</p>
            <p className="text-3xl font-semibold tabular-nums tracking-tight">{stats.average === null ? "—" : stats.average.toFixed(2)}</p>
            <p className="text-xs text-muted-foreground">{t("reviews.total", { count: formatNumber(stats.count, intl) })}</p>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">{t("reviews.distribution")}</p>
            {[5, 4, 3, 2, 1].map((n) => {
              const c = stats.distribution[n - 1];
              return (
                <div key={n} className="flex items-center gap-2 text-xs">
                  <span className="w-12 shrink-0 text-muted-foreground">{t("reviews.stars", { count: n })}</span>
                  <div className="h-2 flex-1 rounded-full bg-muted">
                    <div className="h-2 rounded-full bg-amber-400" style={{ width: `${(c / maxBar) * 100}%` }} />
                  </div>
                  <span className="w-8 text-right tabular-nums">{c}</span>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {breakdowns.map(({ d, rows }) => (
          <BreakdownCard key={d} title={t(`reviews.breakdown.${d}` as TranslationKey)} rows={rows} t={t} intl={intl} />
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("reviews.list")}</CardTitle>
          <CardDescription>{t("reviews.shown", { shown: Math.min(listed.length, LIST_LIMIT), total: listed.length })}</CardDescription>
        </CardHeader>
        <CardContent>
          {listed.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("reviews.none")}</p>
          ) : (
            <ul className="divide-y">
              {listed.slice(0, LIST_LIMIT).map((r) => {
                const parts = [r.link.skuCode, r.link.profileName, r.link.color, r.link.size].filter(Boolean);
                return (
                  <li key={r.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:gap-4">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <Stars n={r.rating} />
                        <span>{dateFmt.format(r.createdAt)}</span>
                        {r.topics.map((tp) => (
                          <Badge key={tp} variant="secondary">
                            {t(`reviews.topics.${tp}` as TranslationKey)}
                          </Badge>
                        ))}
                      </div>
                      <p className="whitespace-pre-wrap break-words text-sm">{r.text || <span className="text-muted-foreground">{t("reviews.noText")}</span>}</p>
                      <p className="text-xs text-muted-foreground">
                        {r.link.by === null ? (
                          t("reviews.unmatched")
                        ) : (
                          <>
                            {parts.join(" · ")}
                            {r.link.by === "listing" ? ` (${t("reviews.viaListing")})` : ""}
                            {r.link.listingId && (
                              <>
                                {" · "}
                                <Link href={`/listings/${r.link.listingId}`} className="text-primary hover:underline">
                                  {t("reviews.openListing")}
                                </Link>
                              </>
                            )}
                          </>
                        )}
                        {r.imageUrl && (
                          <>
                            {" · "}
                            <a href={r.imageUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                              {t("reviews.photo")}
                            </a>
                          </>
                        )}
                      </p>
                    </div>
                    {r.rating <= LOW_RATING_MAX && r.seenAt === null && <SeenButton id={r.id} />}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function ReviewsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <ReviewsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

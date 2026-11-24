import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { SeasonMapping } from "@/components/sections/season-mapping";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { INTL_TAGS } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";
import { SEASON_MIN_LISTINGS } from "@/lib/inbox/model";
import type { SeasonStatus } from "@/lib/seasons/calendar";
import { loadSeasonCalendar } from "@/lib/seasons/queries";
import { cn } from "@/lib/utils";

const STATUS_STYLE: Record<SeasonStatus, string> = {
  prep: "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  soon: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  past: "text-muted-foreground",
};

async function CalendarContent() {
  // Veritabani ve saat her istekte okunur.
  await connection();
  await requireSession();
  const { t, locale } = await getT();
  const intl = INTL_TAGS[locale];
  const { cards, sections } = await loadSeasonCalendar();
  const fmt = new Intl.DateTimeFormat(intl, { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const fmtShort = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", timeZone: "UTC" });
  const at = (day: string) => new Date(`${day}T00:00:00Z`);

  return (
    <div className="space-y-8">
      <ol className="space-y-3" data-testid="season-timeline">
        {cards.map((c) => {
          const { occ } = c;
          const low = occ.status === "prep" && c.sections.length > 0 && c.sections.reduce((n, s) => n + s.appListings, 0) < SEASON_MIN_LISTINGS;
          const listingCount = c.sections.reduce((n, s) => n + s.appListings, 0);
          return (
            <li key={`${occ.key}-${occ.year}`} data-testid={`season-${occ.key}`}>
              <Card size="sm" className={cn(occ.status === "past" && "opacity-70")}>
                <CardHeader>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <CardTitle className="text-base">{t(`seasons.names.${occ.key}` as TranslationKey)}</CardTitle>
                    <Badge variant="outline" className={STATUS_STYLE[occ.status]} data-testid={`season-status-${occ.key}`}>
                      {t(`seasons.status.${occ.status}` as TranslationKey)}
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      {fmt.format(at(occ.date))} ·{" "}
                      {occ.daysLeft > 0 ? t("seasons.daysLeft", { count: occ.daysLeft }) : occ.daysLeft === 0 ? t("seasons.todayIs") : t("seasons.daysAgo", { count: -occ.daysLeft })}
                    </span>
                  </div>
                  <CardDescription>{t("seasons.prepFrom", { date: fmtShort.format(at(occ.prepFrom)), days: occ.leadDays })}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {c.sections.length === 0 ? (
                    <p className="text-muted-foreground">{t("seasons.noSections")}</p>
                  ) : (
                    <>
                      <p>
                        <span className="text-muted-foreground">{t("seasons.sections")}: </span>
                        {c.sections.map((s, i) => (
                          <span key={s.id}>
                            {i > 0 && ", "}
                            <Link href={`/bolumler/${encodeURIComponent(s.id)}`} className="font-medium hover:underline">
                              {s.name}
                            </Link>
                          </span>
                        ))}
                      </p>
                      <p className="text-muted-foreground">
                        {t("seasons.skus", { count: c.totals.skus })} · {t("seasons.listingsLine", { draft: c.totals.draft, active: c.totals.active })}
                      </p>
                      {low && <p className="text-amber-700 dark:text-amber-400">{t("seasons.lowListings", { min: SEASON_MIN_LISTINGS, count: listingCount })}</p>}
                      <p className="text-muted-foreground">{c.lastYearQty > 0 ? t("seasons.lastYear", { qty: c.lastYearQty }) : t("seasons.lastYearNone")}</p>
                    </>
                  )}
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ol>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{t("seasons.mapping.title")}</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">{t("seasons.mapping.description")}</p>
        </div>
        <SeasonMapping rows={sections.map((s) => ({ id: s.id, name: s.name, code: s.code, season: s.season, source: s.source }))} />
      </section>
    </div>
  );
}

async function CalendarHeader() {
  const { t } = await getT();
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <CalendarDays className="size-6" aria-hidden />
          {t("seasons.title")}
        </h1>
        <p className="max-w-3xl text-muted-foreground">{t("seasons.subtitle")}</p>
      </div>
      <Link href="/bolumler" className={buttonVariants({ variant: "outline", size: "sm" })}>
        <ArrowLeft className="size-4" />
        {t("nav.items.sections")}
      </Link>
    </div>
  );
}

export default function SeasonCalendarPage() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <CalendarHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <CalendarContent />
      </Suspense>
    </div>
  );
}

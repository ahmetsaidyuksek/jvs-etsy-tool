import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowLeft, CalendarDays, Lightbulb, Radar, Shirt } from "lucide-react";
import { SeasonMapping } from "@/components/sections/season-mapping";
import { AddIdeaButton } from "@/components/niche/add-idea-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { guessColorHex } from "@/lib/colors/guess";
import { INTL_TAGS } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";
import { SEASON_MIN_LISTINGS } from "@/lib/inbox/model";
import { buildEntries, filterEntries, isActivePhase, monthGrid, nowList, parseCalendarFilter, type CalendarEntry, type CalendarFilter } from "@/lib/niche/calendar-view";
import type { NichePhase } from "@/lib/niche/deadlines";
import { IDEA_STATUS_DOT, type IdeaStatus } from "@/lib/niche/ideas";
import { EVERGREEN_NICHES, NICHE_CATEGORIES, nicheKeyword, seasonNiche, type NicheIdeaGroup } from "@/lib/niche/seasons-data";
import type { SeasonKey } from "@/lib/seasons/calendar";

/** Etkinligin arama cubugu analizi icin kisa terimi: ilk nis sozcugu, urun sozcugu atilmis. */
function seasonSearchTerm(key: SeasonKey): string {
  const k = seasonNiche(key)?.niches[0]?.keywords[0] ?? key;
  return nicheKeyword(k, null).replace(/(shirts?|tees?|sweatshirts?|hoodies?)/g, "").replace(/s+/g, " ").trim();
}
import { ideaCountsBySeason, ideaStatusByKeyword } from "@/lib/niche/service";
import { loadSeasonCalendar, type SeasonCard } from "@/lib/seasons/queries";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

const PHASE_STYLE: Record<NichePhase, string> = {
  upcoming: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  design: "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  live: "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  lastCall: "border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-400",
  ended: "text-muted-foreground",
};
const PHASE_DOT: Record<NichePhase, string> = { upcoming: "bg-sky-500", design: "bg-amber-500", live: "bg-emerald-500", lastCall: "bg-rose-500", ended: "bg-zinc-400" };


function Swatches({ names }: { names: readonly string[] }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {names.map((n) => (
        <span key={n} className="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px]">
          <span className="inline-block size-3 rounded-full border" style={{ backgroundColor: guessColorHex(n) ?? "transparent" }} aria-hidden />
          {n}
        </span>
      ))}
    </span>
  );
}

/** Nis etiketi: tiklayinca Nis bulucuda analiz; listede yoksa yaninda "+" (Fikirlere ekle), varsa durum noktasi. */
function NicheChip({ kw, seasonKey, status }: { kw: string; seasonKey: string | null; status: IdeaStatus | undefined }) {
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full border py-0.5 pr-1 pl-2 text-xs">
      {status && <span className={cn("inline-block size-2 rounded-full", IDEA_STATUS_DOT[status])} aria-hidden />}
      <Link href={`/niches?q=${encodeURIComponent(kw)}`} className="px-0.5 hover:underline" prefetch={false}>
        {kw}
      </Link>
      {!status && <AddIdeaButton keyword={kw} seasonKey={seasonKey} />}
    </span>
  );
}

function NicheChips({ groups, year, seasonKey, statuses, t, compact }: { groups: readonly NicheIdeaGroup[]; year: number | null; seasonKey: string | null; statuses: Map<string, IdeaStatus>; t: (k: TranslationKey) => string; compact?: boolean }) {
  return (
    <div className={cn("grid gap-2", !compact && "sm:grid-cols-2")}>
      {groups.map((g) => (
        <div key={g.group} className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t(`niche.groups.${g.group}` as TranslationKey)}</p>
          <div className="flex flex-wrap gap-1">
            {g.keywords.map((raw) => {
              const kw = nicheKeyword(raw, year);
              return <NicheChip key={kw} kw={kw} seasonKey={seasonKey} status={statuses.get(kw)} />;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function filterHref(f: CalendarFilter, patch: Partial<CalendarFilter>): string {
  const n = { ...f, ...patch };
  const p = new URLSearchParams();
  if (n.cat !== "all") p.set("cat", n.cat);
  if (n.active) p.set("active", "1");
  const s = p.toString();
  return s ? `/sections/calendar?${s}` : "/sections/calendar";
}

async function CalendarContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  // Veritabani ve saat her istekte okunur.
  await connection();
  await requireSession();
  const sp = await searchParams;
  const filter = parseCalendarFilter({ cat: one(sp.cat), active: one(sp.active) });
  const { t, locale } = await getT();
  const intl = INTL_TAGS[locale];
  const [{ cards, sections, today }, ideaCounts, statuses] = await Promise.all([loadSeasonCalendar(), ideaCountsBySeason(), ideaStatusByKeyword()]);
  const fmt = new Intl.DateTimeFormat(intl, { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const fmtShort = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", timeZone: "UTC" });
  const fmtMonth = new Intl.DateTimeFormat(intl, { month: "long", year: "numeric", timeZone: "UTC" });
  const at = (day: string) => new Date(`${day}T00:00:00Z`);
  const tk = (k: TranslationKey) => t(k);
  const name = (key: string) => t(`seasons.names.${key}` as TranslationKey);

  const entries = buildEntries(cards, today);
  const shown = filterEntries(entries, filter);
  const now = nowList(entries);
  const grid = monthGrid(entries, today);

  const countdown = (e: CalendarEntry<SeasonCard>) => {
    const d = e.deadlines;
    if (d.phase === "design") return t("niche.calendar.countdownLive", { n: d.daysToLiveBy });
    if (d.phase === "live") return t("niche.calendar.countdownOrder", { n: d.daysToLastOrder });
    if (d.phase === "upcoming") return occDays(e);
    return "";
  };
  const occDays = (e: CalendarEntry<SeasonCard>) =>
    e.occ.daysLeft > 0 ? t("seasons.daysLeft", { count: e.occ.daysLeft }) : e.occ.daysLeft === 0 ? t("seasons.todayIs") : t("seasons.daysAgo", { count: -e.occ.daysLeft });

  return (
    <div className="space-y-8">
      {/* Simdi listele */}
      <section className="space-y-3" data-testid="niche-now">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{t("niche.calendar.nowTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("niche.calendar.nowHint")}</p>
        </div>
        {now.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("niche.calendar.nowEmpty")}</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {now.map((e) => {
              const top = e.info.niches.flatMap((g) => g.keywords).slice(0, 6).map((k) => nicheKeyword(k, e.occ.year));
              return (
                <Card key={`now-${e.occ.key}-${e.occ.year}`} size="sm">
                  <CardHeader>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base">
                        <a href={`#season-${e.occ.key}-${e.occ.year}`} className="hover:underline">
                          {name(e.occ.key)}
                        </a>
                      </CardTitle>
                      <Badge variant="outline" className={PHASE_STYLE[e.deadlines.phase]}>
                        {t(`niche.phases.${e.deadlines.phase}` as TranslationKey)}
                      </Badge>
                    </div>
                    <CardDescription>
                      {fmtShort.format(at(e.occ.date))} · {countdown(e)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className={cn("h-full rounded-full", PHASE_DOT[e.deadlines.phase])} style={{ width: `${Math.round(e.deadlines.progress * 100)}%` }} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t("niche.calendar.dates.liveBy")}: {fmtShort.format(at(e.deadlines.liveBy))} · {t("niche.calendar.dates.lastOrder")}: {fmtShort.format(at(e.deadlines.lastOrder))}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {top.map((kw) => (
                        <NicheChip key={kw} kw={kw} seasonKey={e.occ.key} status={statuses.get(kw)} />
                      ))}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* 12 aylik gorunum */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">{t("niche.calendar.monthsTitle")}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6" data-testid="niche-months">
          {grid.map((m) => (
            <div key={m.month} className="space-y-1 rounded-lg border bg-card p-2">
              <p className="text-xs font-semibold capitalize">{fmtMonth.format(at(`${m.month}-01`))}</p>
              <ul className="space-y-0.5">
                {m.items.map((x) => (
                  <li key={`${x.key}-${x.date}`} className="flex items-center gap-1.5 text-[11px] leading-tight">
                    <span className={cn("inline-block size-2 shrink-0 rounded-full", PHASE_DOT[x.phase])} aria-hidden />
                    <a href={`#season-${x.key}-${x.date.slice(0, 4)}`} className="truncate hover:underline">
                      {Number(x.date.slice(8, 10))} · {name(x.key)}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
          {(["upcoming", "design", "live", "lastCall", "ended"] as const).map((p) => (
            <span key={p} className="inline-flex items-center gap-1">
              <span className={cn("inline-block size-2 rounded-full", PHASE_DOT[p])} aria-hidden />
              {t(`niche.phases.${p}` as TranslationKey)}
            </span>
          ))}
        </div>
      </section>

      {/* Suzgec */}
      <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="niche-filters">
        <span className="text-muted-foreground">{t("niche.calendar.filters")}:</span>
        {(["all", ...NICHE_CATEGORIES] as const).map((c) => (
          <Link key={c} href={filterHref(filter, { cat: c })} className={buttonVariants({ size: "sm", variant: filter.cat === c ? "default" : "outline" })}>
            {c === "all" ? t("niche.calendar.catAll") : t(`niche.categories.${c}` as TranslationKey)}
          </Link>
        ))}
        <Link href={filterHref(filter, { active: !filter.active })} className={buttonVariants({ size: "sm", variant: filter.active ? "default" : "outline" })}>
          {filter.active ? t("niche.calendar.showAll") : t("niche.calendar.activeOnly")}
        </Link>
      </div>

      {/* Ayrintili zaman cizelgesi */}
      <ol className="space-y-3" data-testid="season-timeline">
        {shown.map((e) => {
          const { occ, info, deadlines: d } = e;
          const c = e.extra;
          const listingCount = c.sections.reduce((n, s) => n + s.appListings, 0);
          const low = occ.status === "prep" && c.sections.length > 0 && listingCount < SEASON_MIN_LISTINGS;
          const counts = ideaCounts.get(occ.key);
          const open = isActivePhase(d.phase) || filter.active;
          return (
            <li key={`${occ.key}-${occ.year}`} id={`season-${occ.key}-${occ.year}`} data-testid={`season-${occ.key}`} className="scroll-mt-20">
              <Card size="sm" className={cn(d.phase === "ended" && "opacity-70")}>
                <CardHeader>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <CardTitle className="text-base">{name(occ.key)}</CardTitle>
                    <Badge variant="outline" className={PHASE_STYLE[d.phase]} data-testid={`season-status-${occ.key}`}>
                      {t(`niche.phases.${d.phase}` as TranslationKey)}
                    </Badge>
                    <Badge variant="outline">{t(`niche.categories.${info.category}` as TranslationKey)}</Badge>
                    <span className="text-sm text-muted-foreground">
                      {fmt.format(at(occ.date))} · {occDays(e)}
                    </span>
                    {/* Bu etkinlik icin alicilarin neler aradigi ve gundem */}
                    <span className="ml-auto flex gap-3 text-xs">
                      <Link href={`/niches?tab=bar&q=${encodeURIComponent(seasonSearchTerm(occ.key))}`} className="text-primary hover:underline">
                        {t("nichePulse.tabs.bar")}
                      </Link>
                      <Link href={`/niches?tab=news`} className="text-primary hover:underline">
                        {t("nichePulse.tabs.news")}
                      </Link>
                    </span>
                  </div>
                  <CardDescription className="flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      {t("niche.calendar.dates.prep")}: <b>{fmtShort.format(at(d.prepFrom))}</b>
                    </span>
                    <span>
                      {t("niche.calendar.dates.liveBy")}: <b>{fmtShort.format(at(d.liveBy))}</b>
                    </span>
                    <span>
                      {t("niche.calendar.dates.lastOrder")}: <b>{fmtShort.format(at(d.lastOrder))}</b>
                    </span>
                    {d.endDate !== occ.date && (
                      <span>
                        {t("niche.calendar.dates.end")}: <b>{fmtShort.format(at(d.endDate))}</b>
                      </span>
                    )}
                  </CardDescription>
                  {d.phase !== "ended" && d.phase !== "upcoming" && (
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className={cn("h-full rounded-full", PHASE_DOT[d.phase])} style={{ width: `${Math.round(d.progress * 100)}%` }} />
                    </div>
                  )}
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <p className="flex gap-2">
                    <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
                    <span>{t(`niche.tips.${occ.key}` as TranslationKey)}</span>
                  </p>
                  <details open={open} className="group space-y-3">
                    <summary className="cursor-pointer text-xs font-medium text-primary">{t("niche.calendar.detailsOpen")}</summary>
                    <div className="grid gap-3 md:grid-cols-[14rem_1fr]">
                      <div className="space-y-2 text-xs">
                        <p className="flex items-center gap-1.5">
                          <Shirt className="size-3.5" aria-hidden />
                          <span className="text-muted-foreground">{t("niche.calendar.product")}:</span> {t(`niche.product.${info.product}` as TranslationKey)}
                        </p>
                        <div className="space-y-1">
                          <p className="text-muted-foreground">{t("niche.calendar.colorsCc")}</p>
                          <Swatches names={info.colors.cc} />
                        </div>
                        <div className="space-y-1">
                          <p className="text-muted-foreground">{t("niche.calendar.colorsGildan")}</p>
                          <Swatches names={info.colors.gildan} />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-medium">{t("niche.calendar.niches")}</p>
                        <p className="text-[11px] text-muted-foreground">{t("niche.calendar.nichesHint")}</p>
                        <NicheChips groups={info.niches} year={occ.year} seasonKey={occ.key} statuses={statuses} t={tk} />
                      </div>
                    </div>
                  </details>
                  {counts && <p className="text-xs text-muted-foreground">{t("niche.calendar.ideasLine", { idea: counts.idea, designing: counts.designing, listed: counts.listed })}</p>}
                  {c.sections.length === 0 ? (
                    <p className="text-xs text-muted-foreground">{t("seasons.noSections")}</p>
                  ) : (
                    <div className="space-y-0.5 text-xs">
                      <p>
                        <span className="text-muted-foreground">{t("seasons.sections")}: </span>
                        {c.sections.map((s, i) => (
                          <span key={s.id}>
                            {i > 0 && ", "}
                            <Link href={`/sections/${encodeURIComponent(s.id)}`} className="font-medium hover:underline">
                              {s.name}
                            </Link>
                          </span>
                        ))}
                      </p>
                      <p className="text-muted-foreground">
                        {t("seasons.skus", { count: c.totals.skus })} · {t("seasons.listingsLine", { draft: c.totals.draft, active: c.totals.active })}
                      </p>
                      {low && <p className="text-amber-700 dark:text-amber-400">{t("seasons.lowListings", { min: SEASON_MIN_LISTINGS, count: listingCount })}</p>}
                    </div>
                  )}
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ol>

      {/* Her zaman satan nisler */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{t("niche.calendar.evergreenTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("niche.calendar.evergreenHint")}</p>
        </div>
        <Card size="sm">
          <CardContent className="pt-4">
            <NicheChips groups={EVERGREEN_NICHES} year={null} seasonKey={null} statuses={statuses} t={tk} />
          </CardContent>
        </Card>
      </section>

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
      <div className="flex flex-wrap gap-2">
        <Link href="/niches" className={buttonVariants({ size: "sm" })}>
          <Radar className="size-4" />
          {t("niche.openFinder")}
        </Link>
        <Link href="/sections" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <ArrowLeft className="size-4" />
          {t("nav.items.sections")}
        </Link>
      </div>
    </div>
  );
}

export default function SeasonCalendarPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <CalendarHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <CalendarContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

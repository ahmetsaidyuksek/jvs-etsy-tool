"use client";

import { AlertTriangle, CheckCircle2, Copy, ExternalLink, Info, Loader2, RefreshCw, Sparkles, Star } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveNicheIdeaAction } from "@/app/(dashboard)/nisler/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLocale, useT } from "@/lib/i18n/client";
import { INTL_TAGS } from "@/lib/i18n/config";
import type { TranslationKey } from "@/lib/i18n/types";
import type { Reason } from "@/lib/niche/analyze";
import { IDEA_STATUSES, type IdeaStatus } from "@/lib/niche/ideas";
import type { NicheResult } from "@/lib/niche/service";
import { SEASON_KEYS, type SeasonKey } from "@/lib/seasons/calendar";
import { cn } from "@/lib/utils";

const selectCls = "h-8 rounded-lg border border-input bg-background px-2 text-sm";
const VERDICT_STYLE = {
  high: "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  medium: "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  low: "border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-400",
} as const;
const scoreColor = (n: number) => (n >= 60 ? "#10b981" : n >= 40 ? "#f59e0b" : "#f43f5e");
/** Etsy etiketi en fazla 20 karakter */
const ETSY_TAG_MAX = 20;

function Bar({ label, value, invert }: { label: string; value: number; invert?: boolean }) {
  const good = invert ? 100 - value : value;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">{value}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full" style={{ width: `${value}%`, backgroundColor: scoreColor(good) }} />
      </div>
    </div>
  );
}

function ReasonIcon({ tone }: { tone: Reason["tone"] }) {
  if (tone === "good") return <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />;
  if (tone === "bad") return <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />;
  return <Info className="mt-0.5 size-4 shrink-0 text-sky-600" aria-hidden />;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="space-y-0.5 rounded-lg border bg-card px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function NicheResultView({
  result,
  onSearch,
  onRefresh,
  refreshing,
  onIdeaSaved,
}: {
  result: NicheResult;
  onSearch: (keyword: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
  onIdeaSaved: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const intl = INTL_TAGS[locale];
  const nf = new Intl.NumberFormat(intl);
  const pf = new Intl.NumberFormat(intl, { style: "percent", maximumFractionDigits: 0 });
  const dtf = new Intl.DateTimeFormat(intl, { dateStyle: "medium", timeStyle: "short" });
  const { metrics: m, opportunity: o } = result;
  const pct = (x: number) => Math.round(x * 100);
  const seasonName = (k: SeasonKey) => t(`seasons.names.${k}` as TranslationKey);

  const [season, setSeason] = useState<SeasonKey | "">(result.idea?.seasonKey ?? result.suggestedSeason ?? "");
  const [status, setStatus] = useState<IdeaStatus>(result.idea?.status ?? "idea");
  const [priority, setPriority] = useState(result.idea?.priority ?? 2);
  const [notes, setNotes] = useState(result.idea?.notes ?? "");
  const [saving, start] = useTransition();

  const save = () =>
    start(async () => {
      const r = await saveNicheIdeaAction({ keyword: result.keyword, seasonKey: season || null, status, priority, notes });
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("niche.result.ideaSaved", { status: t(`niche.ideaStatus.${r.data.status}` as TranslationKey) }));
      onIdeaSaved();
    });

  const copyTags = async () => {
    const tags = m.tags.map((x) => x.tag).filter((x) => x.length <= ETSY_TAG_MAX).slice(0, 13);
    try {
      await navigator.clipboard.writeText(tags.join(", "));
      toast.success(t("niche.result.copied"));
    } catch {
      toast.error(t("niche.err.failed"));
    }
  };

  const trendDelta = result.previous ? m.total - result.previous.total : 0;

  if (m.total === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">{t("niche.result.empty")}</CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4" data-testid="niche-result">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="text-lg">{t("niche.result.searched", { keyword: result.cacheKey })}</CardTitle>
              <CardDescription>{result.fromCache ? t("niche.result.cached", { time: dtf.format(new Date(result.createdAt)) }) : t("niche.result.fresh")}</CardDescription>
            </div>
            <Button type="button" size="sm" variant="outline" disabled={refreshing} onClick={onRefresh}>
              {refreshing ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              {t("niche.form.refresh")}
            </Button>
            <Link href={`/studyo/prompt?q=${encodeURIComponent(result.keyword)}`} className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-sm hover:bg-muted" data-testid="niche-to-prompts">
              <Sparkles className="size-4" /> {t("studio.bulk.fromNiche")}
            </Link>
          </div>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-[11rem_1fr_1fr]">
          <div className="flex flex-col items-center gap-2">
            <div
              className="grid size-32 place-items-center rounded-full"
              style={{ background: `conic-gradient(${scoreColor(o.score)} ${o.score * 3.6}deg, var(--muted) 0deg)` }}
              role="img"
              aria-label={`${t("niche.result.score")}: ${o.score}`}
            >
              <div className="grid size-24 place-items-center rounded-full bg-card">
                <span className="text-3xl font-bold tabular-nums" data-testid="niche-score">
                  {o.score}
                </span>
              </div>
            </div>
            <Badge variant="outline" className={VERDICT_STYLE[o.verdict]}>
              {t(`niche.result.verdict.${o.verdict}` as TranslationKey)}
            </Badge>
          </div>
          <div className="space-y-3">
            <Bar label={t("niche.result.demand")} value={o.demand} />
            <Bar label={t("niche.result.competition")} value={o.competition} invert />
            <Bar label={t("niche.result.freshness")} value={o.freshness} />
            <p className="text-[11px] leading-snug text-muted-foreground">{t("niche.result.scoreNote")}</p>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">{t("niche.result.why")}</p>
            <ul className="space-y-1.5 text-sm">
              {o.reasons.map((r) => (
                <li key={r.key} className="flex gap-2">
                  <ReasonIcon tone={r.tone} />
                  <span>{t(`niche.reasons.${r.key}` as TranslationKey, r.params)}</span>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("niche.result.total")} value={nf.format(m.total)} hint={t("niche.result.totalHint")} />
        <Stat
          label={t("niche.result.frontFav")}
          value={nf.format(m.favorites.frontMedian)}
          hint={t("niche.result.frontFavHint", { mean: nf.format(m.favorites.frontMean), p75: nf.format(m.favorites.frontP75) })}
        />
        <Stat
          label={t("niche.result.price")}
          value={m.price ? `$${m.price.median.toFixed(2)}` : t("niche.result.noPrice")}
          hint={m.price ? t("niche.result.priceHint", { p25: m.price.p25.toFixed(2), p75: m.price.p75.toFixed(2), median: m.price.median.toFixed(2), min: m.price.min.toFixed(2), max: m.price.max.toFixed(2) }) : undefined}
        />
        <Stat label={t("niche.result.newPerDay")} value={m.newPerDay !== null ? t("niche.result.newPerDayValue", { n: nf.format(m.newPerDay) }) : "—"} hint={t("niche.result.newPerDayHint")} />
        <Stat
          label={t("niche.result.age")}
          value={m.age.frontMedianDays !== null ? t("niche.result.ageValue", { days: nf.format(m.age.frontMedianDays) }) : "—"}
          hint={t("niche.result.ageHint", { pct: pct(m.age.frontNew180Share) })}
        />
        <Stat label={t("niche.result.shops")} value={t("niche.result.shopsValue", { count: m.shops.frontUnique })} hint={t("niche.result.shopsHint", { pct: pct(m.shops.frontTopShare) })} />
        <Stat label={t("niche.result.personalized")} value={pf.format(m.personalizableShare)} hint={t("niche.result.personalizedHint", { pct: pct(m.personalizableShare) })} />
        {m.views ? (
          <Stat label={t("niche.result.views")} value={nf.format(m.views.frontMedianPerDay)} />
        ) : (
          <Stat label={t("niche.result.apparel")} value={pf.format(m.apparelShare)} hint={t("niche.result.apparelHint", { pct: pct(m.apparelShare) })} />
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card size="sm">
          <CardHeader>
            <CardTitle className="text-base">{t("niche.result.coverage")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {result.coverage.count === 0 ? (
              <p className="text-muted-foreground">{t("niche.result.coverageNone")}</p>
            ) : (
              <>
                <p className="font-medium">{t("niche.result.coverageCount", { count: result.coverage.count })}</p>
                <ul className="space-y-1">
                  {result.coverage.listings.map((l) => (
                    <li key={l.id} className="truncate">
                      <Link href={`/listings/${encodeURIComponent(l.id)}`} className="hover:underline">
                        {l.title}
                      </Link>{" "}
                      <span className="text-xs text-muted-foreground">({l.state})</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {result.previous && (
              <div className="border-t pt-2">
                <p className="text-xs text-muted-foreground">{t("niche.result.trend")}</p>
                <p>{t("niche.result.trendValue", { date: dtf.format(new Date(result.previous.createdAt)), total: nf.format(result.previous.total), score: result.previous.score })}</p>
                <p className={cn("text-xs font-medium", trendDelta > 0 ? "text-amber-700 dark:text-amber-400" : trendDelta < 0 ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>
                  {trendDelta > 0 ? t("niche.result.trendUp", { n: nf.format(trendDelta) }) : trendDelta < 0 ? t("niche.result.trendDown", { n: nf.format(trendDelta) }) : t("niche.result.trendSame")}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Star className="size-4" aria-hidden />
              {t("niche.result.saveIdea")}
            </CardTitle>
            {result.idea && <CardDescription>{t("niche.result.ideaSaved", { status: t(`niche.ideaStatus.${result.idea.status}` as TranslationKey) })}</CardDescription>}
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("niche.ideas.season")}</span>
                <select className={cn(selectCls, "w-full")} value={season} onChange={(e) => setSeason(e.target.value as SeasonKey | "")}>
                  <option value="">{t("niche.ideas.noSeason")}</option>
                  {SEASON_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {seasonName(k)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("niche.ideas.status")}</span>
                <select className={cn(selectCls, "w-full")} value={status} onChange={(e) => setStatus(e.target.value as IdeaStatus)}>
                  {IDEA_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {t(`niche.ideaStatus.${s}` as TranslationKey)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("niche.ideas.priority")}</span>
                <select className={cn(selectCls, "w-full")} value={priority} onChange={(e) => setPriority(Number(e.target.value))}>
                  {[1, 2, 3].map((p) => (
                    <option key={p} value={p}>
                      {t(`niche.priority.${p}` as TranslationKey)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {result.suggestedSeason && !result.idea && <p className="text-xs text-muted-foreground">{t("niche.result.seasonHint", { season: seasonName(result.suggestedSeason) })}</p>}
            <textarea
              className="min-h-16 w-full rounded-lg border border-input bg-background px-2 py-1 text-sm"
              value={notes}
              maxLength={2000}
              placeholder={t("niche.ideas.notesPlaceholder")}
              onChange={(e) => setNotes(e.target.value)}
              aria-label={t("niche.ideas.notes")}
            />
            <Button type="button" size="sm" disabled={saving} onClick={save} data-testid="niche-save-idea">
              {saving ? <Loader2 className="animate-spin" /> : <Star />}
              {t("niche.result.saveIdea")}
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card size="sm">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">{t("niche.result.tags")}</CardTitle>
            <Button type="button" size="sm" variant="outline" onClick={() => void copyTags()}>
              <Copy />
              {t("niche.result.copyTags")}
            </Button>
          </div>
          <CardDescription>{t("niche.result.tagsHint")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-1.5">
          {m.tags.map((tg) => (
            <button
              key={tg.tag}
              type="button"
              onClick={() => onSearch(tg.tag)}
              className={cn("rounded-full border px-2.5 py-0.5 text-xs hover:bg-muted", tg.inKeyword && "border-primary/50 bg-primary/5")}
              title={tg.tag.length > ETSY_TAG_MAX ? `> ${ETSY_TAG_MAX}` : undefined}
            >
              {tg.tag} <span className="tabular-nums text-muted-foreground">{pf.format(tg.share)}</span>
              {tg.tag.split(" ").length >= 3 && <span className="ml-1 text-[10px] text-emerald-700 dark:text-emerald-400">{t("niche.result.longTail")}</span>}
            </button>
          ))}
        </CardContent>
      </Card>

      {m.titleTerms.length > 0 && (
        <Card size="sm">
          <CardHeader>
            <CardTitle className="text-base">{t("niche.result.terms")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {m.titleTerms.map((x) => (
              <button key={x.term} type="button" onClick={() => onSearch(x.term)} className="rounded-full border px-2.5 py-0.5 text-xs hover:bg-muted">
                {x.term} <span className="tabular-nums text-muted-foreground">×{x.count}</span>
              </button>
            ))}
          </CardContent>
        </Card>
      )}

      <Card size="sm">
        <CardHeader>
          <CardTitle className="text-base">{t("niche.result.top")}</CardTitle>
          <CardDescription>{t("niche.result.topHint")}</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">#</TableHead>
                <TableHead>{t("niche.result.col.title")}</TableHead>
                <TableHead className="text-right">{t("niche.result.col.price")}</TableHead>
                <TableHead className="text-right">{t("niche.result.col.favs")}</TableHead>
                <TableHead className="text-right">{t("niche.result.col.age")}</TableHead>
                {result.top.some((x) => x.views !== null) && <TableHead className="text-right">{t("niche.result.col.views")}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.top.map((l, i) => (
                <TableRow key={l.id}>
                  <TableCell className="text-muted-foreground tabular-nums">{i + 1}</TableCell>
                  <TableCell className="max-w-[28rem]">
                    <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 hover:underline">
                      <span className="truncate">{l.title}</span>
                      <ExternalLink className="size-3 shrink-0 text-muted-foreground" aria-hidden />
                    </a>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{l.price !== null ? `$${l.price.toFixed(2)}` : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{nf.format(l.favorites)}</TableCell>
                  <TableCell className="text-right tabular-nums">{l.ageDays !== null ? t("niche.result.ageDays", { n: nf.format(l.ageDays) }) : "—"}</TableCell>
                  {result.top.some((x) => x.views !== null) && <TableCell className="text-right tabular-nums">{l.views !== null ? nf.format(l.views) : "—"}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

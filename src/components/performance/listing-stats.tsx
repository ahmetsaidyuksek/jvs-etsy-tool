"use client";

import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SeoBadge } from "@/components/seo/seo-badge";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import type { PerfRow } from "@/lib/performance/queries";
import { FAVORITES_NO_SALE_30D, HIGH_VIEWS_30D, LOW_VIEWS_30D } from "@/lib/performance/stats";
import { Sparkline } from "./sparkline";

const num = (n: number | null) => (n === null ? "—" : n.toLocaleString());

/** Ilan detay sayfasi: kucuk performans blogu (goruntulenme, favori, satis, donusum, trend). Etsy'ye gonderilmemis ilanda ipucu gosterir. */
export function ListingStats({ perf }: { perf: PerfRow | null }) {
  const t = useT();
  if (!perf) {
    return (
      <Card data-testid="listing-stats">
        <CardContent className="text-sm text-muted-foreground">{t("perf.detail.notSent")}</CardContent>
      </Card>
    );
  }
  const stat = (label: string, value: string) => (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
  const conv = perf.conversion === null ? "—" : `${(perf.conversion * 100).toFixed(perf.conversion < 0.1 ? 2 : 1)}%`;
  return (
    <Card data-testid="listing-stats">
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium">{t("perf.detail.title")}</h2>
          <Link href="/satislar/performans" className="text-sm text-primary hover:underline">
            {t("perf.detail.seeAll")}
          </Link>
        </div>
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
          {stat(t("perf.detail.views7"), num(perf.views7))}
          {stat(t("perf.detail.views30"), num(perf.views30))}
          {stat(t("perf.detail.favorites30"), num(perf.favorites30))}
          {stat(t("perf.detail.sales30"), String(perf.sales30))}
          {stat(t("perf.detail.conversion"), conv)}
          <div>
            <div className="text-xs text-muted-foreground">{t("seo.column")}</div>
            <SeoBadge result={{ score: perf.seoScore, band: perf.seoBand }} className="mt-1" />
          </div>
          {perf.views30 !== null && (
            <div>
              <div className="text-xs text-muted-foreground">{t("perf.columns.trend")}</div>
              <Sparkline values={perf.spark} title={t("perf.trendTitle")} />
            </div>
          )}
        </div>
        {perf.views30 === null && <p className="text-xs text-muted-foreground">{t("perf.noDataHint")}</p>}
        {perf.views30 !== null && perf.partial && <p className="text-xs text-muted-foreground">{t("perf.partial", { days: perf.spanDays })}</p>}
        {perf.flags.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {perf.flags.map((f) => (
              <Badge key={f} variant="outline" title={t(`perf.flagHints.${f}` as TranslationKey, f === "lowViews" ? { views: LOW_VIEWS_30D } : { views: HIGH_VIEWS_30D, favorites: FAVORITES_NO_SALE_30D })}>
                {t(`perf.flags.${f}` as TranslationKey)}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

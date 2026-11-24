import Link from "next/link";
import { connection } from "next/server";
import { formatNumber } from "@/components/dashboard/format";
import { RecordStatsButton } from "@/components/money/record-stats-button";
import { INTL_TAGS } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import { loadShopStatsView } from "@/lib/shop-stats/service";
import type { StatDeltas } from "@/lib/shop-stats/stats";
import { cn } from "@/lib/utils";

function Delta({ value, digits = 0, span }: { value: number | null | undefined; digits?: number; span: string }) {
  if (value === null || value === undefined) return <span className="text-muted-foreground">—</span>;
  const text = `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;
  return (
    <span className={cn("tabular-nums", value > 0 && "text-emerald-600 dark:text-emerald-400", value < 0 && "text-destructive", value === 0 && "text-muted-foreground")}>
      {text}
      <span className="ml-1 text-muted-foreground">{span}</span>
    </span>
  );
}

/** Ana sayfa: mağaza sayaçları (son gece kaydı) ve 7/30 günlük farklar. Etsy'den yalnızca okunmuş yerel kayıtlar. */
export async function ShopStatsCard() {
  await connection();
  const [{ t, locale }, view] = await Promise.all([getT(), loadShopStatsView()]);
  const intl = INTL_TAGS[locale];
  const items: { label: string; value: string; pick: (d: StatDeltas) => number | null; digits?: number }[] = view
    ? [
        { label: t("shopStats.favorers"), value: view.latest.numFavorers === null ? "—" : formatNumber(view.latest.numFavorers, intl), pick: (d) => d.numFavorers },
        { label: t("shopStats.reviewCount"), value: view.latest.reviewCount === null ? "—" : formatNumber(view.latest.reviewCount, intl), pick: (d) => d.reviewCount },
        { label: t("shopStats.reviewAverage"), value: view.latest.reviewAverage === null ? "—" : view.latest.reviewAverage.toFixed(2), pick: (d) => d.reviewAverage, digits: 2 },
        { label: t("shopStats.sold"), value: view.latest.soldCount === null ? "—" : formatNumber(view.latest.soldCount, intl), pick: (d) => d.soldCount },
        { label: t("shopStats.active"), value: view.latest.activeListings === null ? "—" : formatNumber(view.latest.activeListings, intl), pick: (d) => d.activeListings },
      ]
    : [];
  return (
    <section aria-label={t("shopStats.title")} className="space-y-2" data-testid="shop-stats-card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">
          {t("shopStats.title")}
          {view ? ` · ${t("shopStats.updated", { day: view.latest.day })}` : ""}
        </h2>
        <div className="flex items-center gap-2">
          <RecordStatsButton />
          <Link href="/satislar/yorumlar" className="text-sm text-primary hover:underline">
            {t("shopStats.open")}
          </Link>
        </div>
      </div>
      {!view ? (
        <p className="rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground">{t("shopStats.empty")}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {items.map((i) => (
              <div key={i.label} className="space-y-0.5 rounded-lg border bg-card px-3 py-2">
                <p className="text-xs text-muted-foreground">{i.label}</p>
                <p className="text-lg font-semibold tabular-nums">{i.value}</p>
                {view.d7 || view.d30 ? (
                  <p className="space-x-3 text-xs">
                    {view.d7 && <Delta value={i.pick(view.d7)} digits={i.digits} span={view.d7.spanDays < 7 ? t("shopStats.span", { days: view.d7.spanDays }) : t("shopStats.delta7")} />}
                    {view.d30 && <Delta value={i.pick(view.d30)} digits={i.digits} span={view.d30.spanDays < 30 ? t("shopStats.span", { days: view.d30.spanDays }) : t("shopStats.delta30")} />}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
          {!view.d7 && <p className="text-xs text-muted-foreground">{t("shopStats.noHistory")}</p>}
        </>
      )}
    </section>
  );
}

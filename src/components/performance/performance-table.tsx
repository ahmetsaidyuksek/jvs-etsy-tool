"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ImageIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SeoBadge } from "@/components/seo/seo-badge";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import type { PerfRow } from "@/lib/performance/queries";
import { FAVORITES_NO_SALE_30D, HIGH_VIEWS_30D, LOW_VIEWS_30D, type PerfFlag } from "@/lib/performance/stats";
import { cn } from "@/lib/utils";
import { Sparkline } from "./sparkline";

type SortKey = "title" | "views30" | "favorites30" | "sales30" | "conversion" | "seo";
type Dir = "asc" | "desc";

const FLAG_CLASS: Record<PerfFlag, string> = {
  highViewsNoSales: "bg-destructive/15 text-destructive",
  lowViews: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  favoritesNoSales: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
};

const num = (n: number | null) => (n === null ? "—" : n.toLocaleString());
const pct = (r: number | null) => (r === null ? "—" : `${(r * 100).toFixed(r < 0.1 ? 2 : 1)}%`);

function valueOf(r: PerfRow, key: SortKey): number | string | null {
  switch (key) {
    case "title":
      return r.title.toLowerCase();
    case "views30":
      return r.views30;
    case "favorites30":
      return r.favorites30;
    case "sales30":
      return r.sales30;
    case "conversion":
      return r.conversion;
    case "seo":
      return r.seoScore;
  }
}

/** Siralanabilir performans tablosu (siralama istemcide; filtreler sunucuda adres uzerinden). */
export function PerformanceTable({ rows }: { rows: PerfRow[] }) {
  const t = useT();
  const [sort, setSort] = useState<{ key: SortKey; dir: Dir }>({ key: "views30", dir: "desc" });

  const sorted = useMemo(() => {
    const factor = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = valueOf(a, sort.key);
      const y = valueOf(b, sort.key);
      // Bos degerler (veri yok) her zaman sonda
      if (x === null && y === null) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      if (typeof x === "string" && typeof y === "string") return x.localeCompare(y) * factor;
      return ((x as number) - (y as number)) * factor;
    });
  }, [rows, sort]);

  function header(key: SortKey, label: string, className?: string) {
    const active = sort.key === key;
    return (
      <TableHead className={className} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
        <button
          type="button"
          className={cn("inline-flex items-center gap-1 hover:text-foreground", active ? "text-foreground" : "")}
          title={t("perf.sortBy", { column: label })}
          onClick={() => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "title" ? "asc" : "desc" }))}
        >
          {label}
          {active && (sort.dir === "asc" ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />)}
        </button>
      </TableHead>
    );
  }

  const hintVars = { views: HIGH_VIEWS_30D, favorites: FAVORITES_NO_SALE_30D };
  const lowVars = { views: LOW_VIEWS_30D };

  return (
    <div className="rounded-xl border" data-testid="performance-table">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-14">
              <span className="sr-only">{t("listings.list.image")}</span>
            </TableHead>
            {header("title", t("perf.columns.listing"))}
            {header("views30", t("perf.columns.views30"), "text-right")}
            {header("favorites30", t("perf.columns.favorites30"), "text-right")}
            {header("sales30", t("perf.columns.sales30"), "text-right")}
            {header("conversion", t("perf.columns.conversion"), "text-right")}
            {header("seo", t("perf.columns.seo"))}
            <TableHead>{t("perf.columns.trend")}</TableHead>
            <TableHead>{t("perf.columns.flags")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((r) => (
            <TableRow key={r.id} data-testid="performance-row">
              <TableCell>
                {r.imageUrl ? (
                  /* Harici gorseller (Etsy CDN / Drive) icin next/image yerine duz img */
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={r.imageUrl} alt="" className="size-10 rounded-md bg-muted object-cover" />
                ) : (
                  <div className="flex size-10 items-center justify-center rounded-md bg-muted text-muted-foreground">
                    <ImageIcon className="size-4" />
                  </div>
                )}
              </TableCell>
              <TableCell className="max-w-sm">
                <Link href={`/listings/${r.id}`} className="block truncate font-medium hover:underline" title={r.title}>
                  {r.title}
                </Link>
                <div className="text-xs text-muted-foreground">{r.sku ?? ""}</div>
              </TableCell>
              <TableCell className="text-right tabular-nums" title={r.views30 === null ? t("perf.noDataHint") : r.partial ? t("perf.partial", { days: r.spanDays }) : undefined}>
                {num(r.views30)}
                {r.views30 !== null && r.partial ? <span className="text-muted-foreground">*</span> : null}
              </TableCell>
              <TableCell className="text-right tabular-nums">{num(r.favorites30)}</TableCell>
              <TableCell className="text-right tabular-nums">{r.sales30}</TableCell>
              <TableCell className="text-right tabular-nums">{pct(r.conversion)}</TableCell>
              <TableCell>
                <SeoBadge result={{ score: r.seoScore, band: r.seoBand }} />
              </TableCell>
              <TableCell>{r.views30 === null ? <span className="text-xs text-muted-foreground">{t("perf.noData")}</span> : <Sparkline values={r.spark} title={t("perf.trendTitle")} />}</TableCell>
              <TableCell>
                <div className="flex flex-col items-start gap-1">
                  {r.flags.map((f) => (
                    <Badge
                      key={f}
                      variant="outline"
                      className={cn("border-transparent", FLAG_CLASS[f])}
                      title={t(`perf.flagHints.${f}` as TranslationKey, f === "lowViews" ? lowVars : hintVars)}
                    >
                      {t(`perf.flags.${f}` as TranslationKey)}
                    </Badge>
                  ))}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { createContext, useContext, useMemo, useState } from "react";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ClipboardPaste, ExternalLink, Trash2 } from "lucide-react";
import { deleteAdsAction, previewAdsAction, saveAdsAction } from "@/app/(dashboard)/sales/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AdsParsedRow } from "@/lib/sales/ads-parse";
import { marginPct, type BreakdownRow, type ListingRow, type Totals } from "@/lib/sales/profit";
import type { SalesPageData } from "@/lib/sales/service";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

const Currency = createContext("USD");
function useMoney() {
  const currency = useContext(Currency);
  const formatter = new Intl.NumberFormat("en-US", { style: "currency", currency });
  return (cents: number) => formatter.format(cents / 100);
}
const PRESETS = ["7", "30", "month", "lastMonth", "90", "year"] as const;

function Delta({ now, prev, invert }: { now: number; prev: number; invert?: boolean }) {
  if (!prev) return null;
  const pct = Math.round(((now - prev) / Math.abs(prev)) * 100);
  if (!Number.isFinite(pct) || pct === 0) return null;
  const good = invert ? pct < 0 : pct > 0;
  return (
    <span className={cn("inline-flex items-center text-xs", good ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
      {pct > 0 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
      {Math.abs(pct)}%
    </span>
  );
}

/** Basit gunluk grafik: ciro cubuklari + kar cizgisi (SVG). */
function DailyChart({ days }: { days: SalesPageData["report"]["days"] }) {
  const money = useMoney();
  const t = useT();
  if (days.length === 0) return null;
  const W = 1000;
  const H = 220;
  const max = Math.max(1, ...days.map((d) => Math.max(d.revenueCents, d.profitCents)));
  const min = Math.min(0, ...days.map((d) => d.profitCents));
  const y = (v: number) => H - 20 - ((v - min) / (max - min || 1)) * (H - 40);
  const bw = W / days.length;
  const pts = days.map((d, i) => `${i * bw + bw / 2},${y(d.profitCents)}`).join(" ");
  return (
    <div className="space-y-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-48 w-full" role="img" aria-label={t("sales2.chart")}>
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} className="stroke-border" strokeWidth="1" />
        {days.map((d, i) => (
          <rect key={d.day} x={i * bw + bw * 0.15} width={bw * 0.7} y={Math.min(y(d.revenueCents), y(0))} height={Math.abs(y(0) - y(d.revenueCents))} className="fill-primary/30">
            <title>{`${d.day}: ${money(d.revenueCents)} / ${money(d.profitCents)}`}</title>
          </rect>
        ))}
        <polyline points={pts} fill="none" className="stroke-emerald-500" strokeWidth="2.5" />
      </svg>
      <p className="flex gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className="size-2.5 rounded-sm bg-primary/30" /> {t("sales2.kpi.revenue")}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-0.5 w-4 bg-emerald-500" /> {t("sales2.kpi.profit")}
        </span>
        <span className="ml-auto">
          {days[0].day} → {days[days.length - 1].day}
        </span>
      </p>
    </div>
  );
}

type SortKey = "title" | "units" | "revenueCents" | "feesCents" | "costCents" | "adsCents" | "profitCents" | "margin" | "roas";

function Table({ rows, kind }: { rows: (ListingRow | BreakdownRow)[]; kind: "listing" | "axis" }) {
  const money = useMoney();
  const t = useT();
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "revenueCents", desc: true });
  const sorted = useMemo(() => {
    const val = (r: ListingRow | BreakdownRow): number | string =>
      sort.key === "title" ? ("title" in r ? r.title : r.key).toLowerCase() : sort.key === "margin" ? marginPct(r) : sort.key === "roas" ? (("roas" in r ? r.roas : null) ?? -1) : r[sort.key];
    return [...rows].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const c = typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number);
      return sort.desc ? -c : c;
    });
  }, [rows, sort]);
  const cols: { key: SortKey; label: string; num?: boolean }[] = [
    { key: "title", label: kind === "listing" ? t("sales2.col.listing") : t("sales2.col.value") },
    { key: "units", label: t("sales2.col.units"), num: true },
    { key: "revenueCents", label: t("sales2.kpi.revenue"), num: true },
    { key: "feesCents", label: t("sales2.kpi.fees"), num: true },
    { key: "costCents", label: t("sales2.kpi.cost"), num: true },
    { key: "adsCents", label: t("sales2.kpi.ads"), num: true },
    { key: "profitCents", label: t("sales2.kpi.profit"), num: true },
    { key: "margin", label: t("sales2.kpi.margin"), num: true },
    ...(kind === "listing" ? [{ key: "roas" as const, label: "ROAS", num: true }] : []),
  ];
  if (rows.length === 0) return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("sales2.empty")}</p>;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            {cols.map((c) => (
              <th key={c.key} className={cn("px-2 py-2 font-medium", c.num ? "text-right" : "text-left")}>
                <button type="button" className="hover:text-foreground" onClick={() => setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : c.key !== "title" }))}>
                  {c.label} {sort.key === c.key ? (sort.desc ? "↓" : "↑") : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const title = "title" in r ? r.title : r.key;
            const id = "etsyListingId" in r ? r.etsyListingId : null;
            return (
              <tr key={r.key} className={cn("border-t", r.profitCents < 0 && "bg-red-500/5")}>
                <td className="max-w-[28rem] px-2 py-1.5">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate" title={title}>
                      {title || "—"}
                    </span>
                    {id && (
                      <a href={`https://www.etsy.com/listing/${id}`} target="_blank" rel="noreferrer" className="shrink-0 text-muted-foreground hover:text-foreground" aria-label="Etsy">
                        <ExternalLink className="size-3.5" />
                      </a>
                    )}
                    {r.unknownCost > 0 && (
                      <Badge variant="outline" className="shrink-0 text-[10px] text-amber-600" title={t("sales2.unknownCostHint")}>
                        {t("sales2.unknownCost", { count: r.unknownCost })}
                      </Badge>
                    )}
                  </span>
                </td>
                <td className="px-2 text-right tabular-nums">{r.units}</td>
                <td className="px-2 text-right tabular-nums">{money(r.revenueCents)}</td>
                <td className="px-2 text-right tabular-nums text-muted-foreground">{money(r.feesCents)}</td>
                <td className="px-2 text-right tabular-nums text-muted-foreground">{money(r.costCents)}</td>
                <td className="px-2 text-right tabular-nums text-muted-foreground">{r.adsCents ? money(r.adsCents) : "—"}</td>
                <td className={cn("px-2 text-right font-medium tabular-nums", r.profitCents < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400")}>{money(r.profitCents)}</td>
                <td className="px-2 text-right tabular-nums">{r.revenueCents ? `${marginPct(r)}%` : "—"}</td>
                {kind === "listing" && <td className="px-2 text-right tabular-nums">{"roas" in r && r.roas != null ? r.roas.toFixed(2) : "—"}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Ads panelinden yapistirma: donem + tablo -> onizleme (eslesen/eslesmeyen) -> kaydet. */
function AdsDialog({ onClose, defaultFrom, defaultTo }: { onClose: () => void; defaultFrom: string; defaultTo: string }) {
  const money = useMoney();
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<(AdsParsedRow & { matchedId: string | null })[] | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("sales2.ads.title")}</DialogTitle>
          <DialogDescription>{t("sales2.ads.hint")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-3">
          <div className="space-y-1">
            <Label htmlFor="ads-from">{t("sales2.from")}</Label>
            <Input id="ads-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ads-to">{t("sales2.to")}</Label>
            <Input id="ads-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        <Textarea rows={8} value={text} placeholder={t("sales2.ads.placeholder")} onChange={(e) => (setText(e.target.value), setPreview(null))} className="font-mono text-xs" data-testid="ads-paste" />
        {preview && (
          <div className="max-h-64 overflow-y-auto rounded-lg border text-xs" data-testid="ads-preview">
            <table className="w-full">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-2 py-1 text-left">{t("sales2.col.listing")}</th>
                  <th className="px-2 py-1 text-right">{t("sales2.ads.clicks")}</th>
                  <th className="px-2 py-1 text-right">{t("sales2.ads.spend")}</th>
                  <th className="px-2 py-1 text-right">{t("sales2.ads.revenue")}</th>
                  <th className="px-2 py-1 text-left">{t("sales2.ads.match")}</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((r, i) => (
                  <tr key={i} className="border-t">
                    <td className="max-w-80 truncate px-2 py-1" title={r.title}>
                      {r.title}
                    </td>
                    <td className="px-2 text-right">{r.clicks}</td>
                    <td className="px-2 text-right">{money(r.spendCents)}</td>
                    <td className="px-2 text-right">{money(r.revenueCents)}</td>
                    <td className={cn("px-2", r.matchedId ? "text-emerald-600" : "text-amber-600")}>{r.matchedId ? `#${r.matchedId}` : t("sales2.ads.unmatched")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("st.drive.cancel")}
          </Button>
          {!preview ? (
            <Button
              busy={pending} disabled={pending || !text.trim()}
              onClick={() =>
                start(async () => {
                  const r = await previewAdsAction(text);
                  if (!r.ok) return void toast.error(r.error);
                  setPreview(r.data.rows);
                })
              }
              data-testid="ads-preview-run"
            >
              {t("sales2.ads.preview")}
            </Button>
          ) : (
            <Button
              busy={pending} disabled={pending || !from || !to || from > to}
              onClick={() =>
                start(async () => {
                  const r = await saveAdsAction(from, to, text);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success(t("sales2.ads.saved", { rows: r.data.rows, matched: r.data.matched }));
                  onClose();
                  router.refresh();
                })
              }
              data-testid="ads-save"
            >
              {t("sales2.ads.save", { count: preview.length })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Satislar: donem secimi, ozet kartlari, gunluk grafik, ilan / style / beden / renk tablolari, Ads tablolari. */
type DashboardProps = { data: SalesPageData; range: { from: string; to: string }; preset: string | null };

export function SalesDashboard(props: DashboardProps) {
  return <Currency.Provider value={props.data.currency}><Report {...props} /></Currency.Provider>;
}

function Report({ data, range, preset }: DashboardProps) {
  const money = useMoney();
  const t = useT();
  const router = useRouter();
  const [, start] = useTransition();
  const [tab, setTab] = useState<"listings" | "style" | "size" | "color">("listings");
  const [adsOpen, setAdsOpen] = useState(false);
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const { report, previous } = data;
  const tt = report.totals;
  const kpis: { key: keyof Totals | "margin"; label: string; value: string; now: number; prev: number; invert?: boolean }[] = [
    { key: "revenueCents", label: t("sales2.kpi.revenue"), value: money(tt.revenueCents), now: tt.revenueCents, prev: previous.revenueCents },
    { key: "feesCents", label: t("sales2.kpi.fees"), value: money(tt.feesCents), now: tt.feesCents, prev: previous.feesCents, invert: true },
    { key: "costCents", label: t("sales2.kpi.cost"), value: money(tt.costCents), now: tt.costCents, prev: previous.costCents, invert: true },
    { key: "adsCents", label: t("sales2.kpi.ads"), value: money(tt.adsCents), now: tt.adsCents, prev: previous.adsCents, invert: true },
    { key: "profitCents", label: t("sales2.kpi.profit"), value: money(tt.profitCents), now: tt.profitCents, prev: previous.profitCents },
    { key: "margin", label: t("sales2.kpi.margin"), value: `${marginPct(tt)}%`, now: marginPct(tt), prev: marginPct(previous) },
    { key: "orders", label: t("sales2.kpi.orders"), value: `${tt.orders} / ${tt.units}`, now: tt.units, prev: previous.units },
  ];

  return (
    <div className="space-y-5" data-testid="sales-dashboard">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("sales2.title")}</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">{t("sales2.subtitle")}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          {/* Tarih tarayicinin saat diliminde yazilir; sunucu farkli dilimde oldugu icin hydration uyarisi bastirilir. */}
          <span className="text-xs text-muted-foreground" suppressHydrationWarning>
            {data.lastSync ? t("sales2.lastSync", { at: new Date(data.lastSync).toLocaleString("en-US") }) : t("sales2.neverSynced")}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        {data.currencies.map(code => (
          <Link key={code} href={`/sales?currency=${code}&from=${range.from}&to=${range.to}`} aria-current={code === data.currency ? "page" : undefined}
            className={cn("rounded-md border px-2.5 py-1 text-sm", code === data.currency && "bg-primary text-primary-foreground")}>{code}</Link>
        ))}
        {PRESETS.map((p) => (
          <Link key={p} href={`/sales?currency=${data.currency}&p=${p}`} className={cn("rounded-md border px-2.5 py-1 text-sm", preset === p ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
            {t(`sales2.preset.${p}`)}
          </Link>
        ))}
        <span className="mx-1 hidden h-6 w-px bg-border sm:block" />
        <Input type="date" className="h-8 w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={t("sales2.from")} />
        <Input type="date" className="h-8 w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label={t("sales2.to")} />
        <Button size="sm" variant="outline" disabled={!from || !to || from > to} onClick={() => router.push(`/sales?currency=${data.currency}&from=${from}&to=${to}`)}>
          {t("sales2.apply")}
        </Button>
      </div>

      {data.orderCount === 0 && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{t("sales2.firstSync")}</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7" data-testid="sales-kpis">
        {kpis.map((k) => (
          <div key={k.key} className={cn("rounded-xl border bg-card p-3", k.key === "profitCents" && (tt.profitCents < 0 ? "border-red-500/40" : "border-emerald-500/40"))}>
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="text-lg font-semibold tabular-nums">{k.value}</p>
            <Delta now={k.now} prev={k.prev} invert={k.invert} />
          </div>
        ))}
      </div>
      {tt.unknownCost > 0 && <p className="text-xs text-amber-600 dark:text-amber-400">{t("sales2.unknownCostTotal", { count: tt.unknownCost })}</p>}

      <Card>
        <CardHeader>
          <CardTitle>{t("sales2.chart")}</CardTitle>
        </CardHeader>
        <CardContent>
          <DailyChart days={report.days} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap gap-1" role="tablist">
            {(["listings", "style", "size", "color"] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("rounded-md px-3 py-1.5 text-sm font-medium", tab === k ? "bg-muted" : "text-muted-foreground hover:bg-muted/60")}>
                {t(`sales2.tabs.${k}`)}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>{tab === "listings" ? <Table rows={report.listings} kind="listing" /> : <Table rows={report[tab]} kind="axis" />}</CardContent>
      </Card>

      {data.currency === "USD" && <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {t("sales2.ads.cardTitle")}
            <Button size="sm" variant="outline" className="ml-auto" onClick={() => setAdsOpen(true)} data-testid="ads-open">
              <ClipboardPaste /> {t("sales2.ads.paste")}
            </Button>
          </CardTitle>
          <CardDescription>{t("sales2.ads.cardHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          {data.imports.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("sales2.ads.none")}</p>
          ) : (
            <ul className="divide-y rounded-lg border text-sm">
              {data.imports.map((imp) => (
                <li key={imp.start + imp.end} className="flex items-center gap-3 px-3 py-2">
                  <span className="font-medium">
                    {imp.start.slice(0, 10)} → {imp.end.slice(0, 10)}
                  </span>
                  <span className="text-muted-foreground">{t("sales2.ads.importLine", { rows: imp.rows, matched: imp.matched, spend: money(imp.spendCents) })}</span>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    className="ml-auto text-destructive"
                    aria-label={t("ctlg.delete")}
                    onClick={() =>
                      window.confirm(t("sales2.ads.confirmDelete")) &&
                      start(async () => {
                        const r = await deleteAdsAction(imp.start, imp.end);
                        if (!r.ok) return void toast.error(r.error);
                        router.refresh();
                      })
                    }
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>}
      {adsOpen && <AdsDialog onClose={() => setAdsOpen(false)} defaultFrom={range.from} defaultTo={range.to} />}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, ImagePlus, Loader2, Pencil, Ruler, Trash2, X } from "lucide-react";
import {
  completeModelMediaAction,
  deleteModelMediaAction,
  failModelMediaAction,
  moveModelMediaAction,
  prepareModelMediaAction,
  renameModelMediaAction,
  setModelMediaIncludeAction,
} from "@/app/(dashboard)/katalog/media-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SingleSelect } from "@/components/profiles/multi-select";
import { CARE_ITEMS, canvasToPngBlob, renderChart, type CareItem, type ChartData, type ChartOptions, type ChartTheme, type ChartUnit } from "@/lib/brand-catalog/charts";
import { CHART_KINDS, MAX_MEDIA_TITLE, MAX_MODEL_MEDIA, type ChartKind, type ModelMediaDTO } from "@/lib/brand-catalog/media-core";
import { COLOR_ORDERS, sortColors, type ColorOrder } from "@/lib/brand-catalog/model-core";
import type { SharedColorDTO } from "@/lib/brand-catalog/service";
import type { CatalogStyle } from "@/lib/brand-catalog/types";
import { checkFile, guessMime, mediaThumbUrl, readImageSize } from "@/lib/profile-media/client";
import { putFile } from "@/lib/uploads/browser";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Bir gorseli modele yukler: hazirla -> Drive'a PUT -> tamamla. Doner: guncel liste ya da null. */
async function uploadBlob(modelId: string, blob: Blob, mimeType: string, title: string, size: { width: number; height: number } | null, chartKind: ChartKind | null): Promise<ModelMediaDTO[] | null> {
  const prep = await prepareModelMediaAction({
    origin: window.location.origin,
    modelId,
    title,
    mimeType: mimeType as "image/png",
    size: blob.size,
    width: size?.width ?? null,
    height: size?.height ?? null,
    source: chartKind ? "chart" : "upload",
    chartKind,
  });
  if (!prep.ok) {
    toast.error(prep.error);
    return null;
  }
  try {
    const { id } = await putFile(prep.data.uploadUrl, blob, mimeType, () => undefined);
    const done = await completeModelMediaAction(prep.data.id, id);
    if (!done.ok) {
      toast.error(done.error);
      return null;
    }
    return done.data;
  } catch (err) {
    await failModelMediaAction(prep.data.id);
    toast.error(err instanceof Error ? err.message : String(err));
    return null;
  }
}

function MediaCard({ m, first, last, busy, onState }: { m: ModelMediaDTO; first: boolean; last: boolean; busy: boolean; onState: (p: Promise<{ ok: true; data: ModelMediaDTO[] } | { ok: false; error: string }>) => void }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(m.title);
  return (
    <li className={cn("flex flex-col overflow-hidden rounded-xl border bg-card shadow-xs", !m.include && "opacity-60")} data-testid="model-media-card">
      <div className="relative aspect-square bg-muted">
        {m.status === "uploaded" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={mediaThumbUrl(m.id, 400)} alt={m.title} className="size-full object-contain" loading="lazy" />
        ) : (
          <span className="flex size-full items-center justify-center text-xs text-muted-foreground">{t(m.status === "failed" ? "ctlg.media.failed" : "ctlg.media.pending")}</span>
        )}
        {m.source === "chart" && <Badge className="absolute top-1.5 left-1.5" variant="secondary">{t("ctlg.media.chart")}</Badge>}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-2">
        {editing ? (
          <div className="flex items-center gap-1">
            <Input className="h-7" value={title} maxLength={MAX_MEDIA_TITLE} autoFocus onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (onState(renameModelMediaAction(m.id, title)), setEditing(false))} />
            <Button size="icon-xs" variant="outline" aria-label={t("mlib.colors.save")} disabled={busy || !title.trim()} onClick={() => (onState(renameModelMediaAction(m.id, title)), setEditing(false))}>
              <Check />
            </Button>
            <Button size="icon-xs" variant="outline" aria-label={t("mlib.colors.cancel")} onClick={() => (setTitle(m.title), setEditing(false))}>
              <X />
            </Button>
          </div>
        ) : (
          <button type="button" className="group flex items-center gap-1 text-left text-sm font-medium" onClick={() => setEditing(true)}>
            <span className="min-w-0 flex-1 truncate">{m.title}</span>
            <Pencil className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />
          </button>
        )}
        <p className="truncate font-mono text-[10px] text-muted-foreground" title={m.fileName}>
          {m.fileName}
        </p>
        <label className="flex items-center gap-1.5 text-xs">
          <Checkbox checked={m.include} disabled={busy} onCheckedChange={(v) => onState(setModelMediaIncludeAction(m.id, v === true))} />
          {t("ctlg.media.include")}
        </label>
        <div className="mt-auto flex items-center gap-1">
          <Button size="icon-xs" variant="ghost" aria-label={t("ctlg.media.left")} disabled={busy || first} onClick={() => onState(moveModelMediaAction(m.id, "up"))}>
            <ArrowLeft />
          </Button>
          <Button size="icon-xs" variant="ghost" aria-label={t("ctlg.media.right")} disabled={busy || last} onClick={() => onState(moveModelMediaAction(m.id, "down"))}>
            <ArrowRight />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            className="ml-auto text-destructive"
            aria-label={t("ctlg.delete")}
            disabled={busy}
            onClick={() => window.confirm(t("ctlg.media.confirmDelete", { name: m.title })) && onState(deleteModelMediaAction(m.id))}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
    </li>
  );
}

const CHART_DEFAULT_TITLE: Record<ChartKind, string> = { size: "Size Chart", color: "Color Chart", care: "Care Instructions", order: "How to Order", details: "Product Details" };
const CARE_LABELS_EN: Record<CareItem, string> = {
  washCold: "Machine wash cold",
  insideOut: "Wash inside out",
  noBleach: "Do not bleach",
  tumbleLow: "Tumble dry low",
  hangDry: "Hang to dry",
  ironLow: "Iron on low heat",
  noIronPrint: "Do not iron on print",
  noDryClean: "Do not dry clean",
};

/** Chart olusturucu: tur sec, ayarla, onizle, modele ekle (PNG 2000x2000, Drive'a). */
function ChartDialog({ open, onOpenChange, style, colors, onAdded, canAdd }: { open: boolean; onOpenChange: (o: boolean) => void; style: CatalogStyle; colors: SharedColorDTO[]; onAdded: (list: ModelMediaDTO[]) => void; canAdd: boolean }) {
  const t = useT();
  const [kind, setKind] = useState<ChartKind>("size");
  const [titles, setTitles] = useState<Record<ChartKind, string>>({ ...CHART_DEFAULT_TITLE });
  const [subtitle, setSubtitle] = useState(`${style.brand} ${style.style} · ${style.name}`.trim());
  const [footers, setFooters] = useState<Record<ChartKind, string>>({
    size: "Measurements are taken flat. Allow ±1 in.",
    color: "Colors may vary slightly by screen.",
    care: style.care || "",
    order: "",
    details: "",
  });
  const [theme, setTheme] = useState<ChartTheme>("light");
  const [accent, setAccent] = useState("#E0703A");
  const [unit, setUnit] = useState<ChartUnit>("both");
  const [showSleeve, setShowSleeve] = useState(Object.values(style.sizeChart).some((r) => r.sleeve > 0));
  const [order, setOrder] = useState<ColorOrder>("alpha");
  const [care, setCare] = useState<CareItem[]>(["washCold", "insideOut", "noBleach", "tumbleLow", "noIronPrint", "noDryClean"]);
  const [orderLines, setOrderLines] = useState("Choose your size\nChoose your color\nAdd personalization (if any)\nAdd to cart and check out");
  const [detailLines, setDetailLines] = useState([style.fabric, style.fit, ...style.features.split(/\r?\n|;/)].map((s) => s.trim()).filter(Boolean).join("\n"));
  const [busy, setBusy] = useState(false);
  // Diyalog icerigi portalda sonradan baglanir: kutu state ile izlenir ki baglaninca cizilsin.
  const [preview, setPreview] = useState<HTMLDivElement | null>(null);

  const data: ChartData = useMemo(
    () => ({ brand: style.brand, code: style.style, name: style.name, sizes: style.sizes, sizeChart: style.sizeChart, colors: sortColors(colors, order).map((c) => ({ name: c.name, hex: c.hex })) }),
    [style, colors, order],
  );
  const opts: ChartOptions = useMemo(
    () => ({ title: titles[kind], subtitle, footer: footers[kind], theme, accent, unit, showSleeve, care, careLabels: CARE_LABELS_EN, lines: (kind === "order" ? orderLines : detailLines).split(/\r?\n/) }),
    [titles, kind, subtitle, footers, theme, accent, unit, showSleeve, care, orderLines, detailLines],
  );

  useEffect(() => {
    if (!open || !preview) return;
    const c = renderChart(kind, data, opts);
    c.className = "h-auto w-full rounded-lg border";
    preview.replaceChildren(c);
  }, [open, preview, kind, data, opts]);

  async function add() {
    setBusy(true);
    try {
      const blob = await canvasToPngBlob(renderChart(kind, data, opts));
      const list = await uploadBlob(style.key, blob, "image/png", titles[kind] || CHART_DEFAULT_TITLE[kind], { width: 2000, height: 2000 }, kind);
      if (list) {
        toast.success(t("ctlg.media.added", { name: titles[kind] }));
        onAdded(list);
        onOpenChange(false);
      }
    } finally {
      setBusy(false);
    }
  }

  const warn = kind === "size" && Object.keys(style.sizeChart).length === 0 ? t("ctlg.chart.noSizes") : kind === "color" && colors.length === 0 ? t("ctlg.chart.noColors") : null;

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{t("ctlg.chart.builder")}</DialogTitle>
          <DialogDescription>{t("ctlg.chart.builderHint")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1" role="tablist">
          {CHART_KINDS.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={cn("rounded-md px-3 py-1.5 text-sm font-medium", kind === k ? "bg-primary text-primary-foreground" : "bg-muted/60 hover:bg-muted")} data-testid={`chart-kind-${k}`}>
              {t(`ctlg.chart.kinds.${k}`)}
            </button>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-[1fr_22rem]">
          <div ref={setPreview} className="min-w-0" data-testid="chart-preview" />
          <div className="space-y-3 text-sm">
            <div className="space-y-1">
              <Label>{t("ctlg.chart.titleLabel")}</Label>
              <Input value={titles[kind]} maxLength={MAX_MEDIA_TITLE} onChange={(e) => setTitles((x) => ({ ...x, [kind]: e.target.value }))} />
              <p className="text-xs text-muted-foreground">{t("ctlg.chart.titleHint")}</p>
            </div>
            <div className="space-y-1">
              <Label>{t("ctlg.chart.subtitle")}</Label>
              <Input value={subtitle} maxLength={120} onChange={(e) => setSubtitle(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <div className="flex-1 space-y-1">
                <Label>{t("ctlg.chart.theme")}</Label>
                <SingleSelect value={theme} onChange={(v) => setTheme(v as ChartTheme)} options={(["light", "dark", "warm"] as const).map((v) => ({ value: v, label: t(`ctlg.chart.themes.${v}`) }))} />
              </div>
              <div className="space-y-1">
                <Label>{t("ctlg.chart.accent")}</Label>
                <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} className="h-8 w-14 cursor-pointer rounded border bg-transparent" />
              </div>
            </div>
            {kind === "size" && (
              <>
                <div className="space-y-1">
                  <Label>{t("ctlg.chart.unit")}</Label>
                  <SingleSelect value={unit} onChange={(v) => setUnit(v as ChartUnit)} options={(["both", "in", "cm"] as const).map((v) => ({ value: v, label: t(`ctlg.chart.units.${v}`) }))} />
                </div>
                <label className="flex items-center gap-2">
                  <Checkbox checked={showSleeve} onCheckedChange={(v) => setShowSleeve(v === true)} /> {t("ctlg.chart.sleeve")}
                </label>
              </>
            )}
            {kind === "color" && (
              <div className="space-y-1">
                <Label>{t("ctlg.chart.order")}</Label>
                <SingleSelect value={order} onChange={(v) => setOrder(v as ColorOrder)} options={COLOR_ORDERS.map((o) => ({ value: o, label: t(`ctlg.order.${o}`) }))} />
              </div>
            )}
            {kind === "care" && (
              <div className="grid grid-cols-1 gap-1">
                {CARE_ITEMS.map((c) => (
                  <label key={c} className="flex items-center gap-2 text-xs">
                    <Checkbox checked={care.includes(c)} onCheckedChange={(v) => setCare((x) => (v === true ? [...x, c].sort((a, b) => CARE_ITEMS.indexOf(a) - CARE_ITEMS.indexOf(b)) : x.filter((y) => y !== c)))} />
                    {CARE_LABELS_EN[c]}
                  </label>
                ))}
              </div>
            )}
            {(kind === "order" || kind === "details") && (
              <div className="space-y-1">
                <Label>{t("ctlg.chart.lines")}</Label>
                <Textarea rows={6} value={kind === "order" ? orderLines : detailLines} onChange={(e) => (kind === "order" ? setOrderLines(e.target.value) : setDetailLines(e.target.value))} />
              </div>
            )}
            <div className="space-y-1">
              <Label>{t("ctlg.chart.footer")}</Label>
              <Input value={footers[kind]} maxLength={160} onChange={(e) => setFooters((x) => ({ ...x, [kind]: e.target.value }))} />
            </div>
            {warn && <p className="text-xs text-amber-600 dark:text-amber-400">{warn}</p>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("st.drive.cancel")}
          </Button>
          <Button onClick={() => void add()} disabled={busy || !canAdd || !titles[kind].trim()} title={canAdd ? undefined : t("ctlg.media.noDrive")} data-testid="chart-add">
            {busy ? <Loader2 className="animate-spin" /> : <ImagePlus />} {t("ctlg.chart.addToModel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Model sayfasi: sabit gorseller (kart). Yukle (ad ver -> dosya adi), chart olustur, ad degistir, sirala, ilana ekle, sil. */
export function ModelMedia({ style, colors, initial, driveConnected }: { style: CatalogStyle; colors: SharedColorDTO[]; initial: ModelMediaDTO[]; driveConnected: boolean }) {
  const t = useT();
  const [list, setList] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [chartOpen, setChartOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const full = list.length >= MAX_MODEL_MEDIA;

  function onState(p: Promise<{ ok: true; data: ModelMediaDTO[] } | { ok: false; error: string }>) {
    setBusy(true);
    void p.then((r) => {
      setBusy(false);
      if (!r.ok) return void toast.error(r.error);
      setList(r.data);
    });
  }

  async function onFile(file: File) {
    const problem = checkFile(file, "image");
    if (problem) return void toast.error(problem);
    const name = title.trim() || file.name.replace(/\.[^.]+$/, "");
    setBusy(true);
    try {
      const size = await readImageSize(file).catch(() => null);
      const res = await uploadBlob(style.key, file, guessMime(file), name, size, null);
      if (res) {
        setList(res);
        setTitle("");
        toast.success(t("ctlg.media.added", { name }));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card data-testid="model-media">
      <CardHeader>
        <CardTitle>
          {t("ctlg.media.title")} <span className="text-sm font-normal text-muted-foreground">({list.length}/{MAX_MODEL_MEDIA})</span>
        </CardTitle>
        <CardDescription>{t("ctlg.media.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!driveConnected && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm">{t("ctlg.media.noDrive")}</p>}
        <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/30 p-2">
          <div className="space-y-1">
            <Label htmlFor="mm-title">{t("ctlg.media.nameLabel")}</Label>
            <Input id="mm-title" className="h-8 w-64" value={title} maxLength={MAX_MEDIA_TITLE} placeholder={t("ctlg.media.namePh")} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => (e.target.files?.[0] && void onFile(e.target.files[0]), (e.target.value = ""))} />
          <Button size="sm" variant="outline" disabled={busy || full || !driveConnected} onClick={() => input.current?.click()} data-testid="media-upload">
            {busy ? <Loader2 className="animate-spin" /> : <ImagePlus />} {t("ctlg.media.upload")}
          </Button>
          <Button size="sm" disabled={busy || full} onClick={() => setChartOpen(true)} data-testid="chart-open">
            <Ruler /> {t("ctlg.chart.builder")}
          </Button>
          <span className="w-full text-xs text-muted-foreground">{t("ctlg.media.nameHint")}</span>
        </div>
        {list.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{t("ctlg.media.empty")}</p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3">
            {list.map((m, i) => (
              <MediaCard key={m.id} m={m} first={i === 0} last={i === list.length - 1} busy={busy} onState={onState} />
            ))}
          </ul>
        )}
      </CardContent>
      {chartOpen && <ChartDialog open onOpenChange={setChartOpen} style={style} colors={colors} onAdded={setList} canAdd={driveConnected} />}
    </Card>
  );
}

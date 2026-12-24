"use client";

import { storageKeyForView } from "@/lib/browser-scope";
import { useBusyState } from "@/lib/ux/pending";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
} from "@/app/(dashboard)/catalog/media-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SingleSelect } from "@/components/profiles/multi-select";
import { MAX_PRINT_AREAS } from "@/lib/mockups/geometry";
import { CARE_ITEMS, PALETTES, canvasToPngBlob, diagramKindOf, ratioHeight, renderChart, renderChartWithBoxes, type CareItem, type DesignBox, type ChartData, type ChartOptions, type ChartPalette, type ChartRatio, type ChartUnit, type SwatchShape } from "@/lib/brand-catalog/charts";
import { GOOGLE_FONTS } from "@/lib/google-fonts";
import type { TranslationKey } from "@/lib/i18n/types";
import { CHART_KINDS, MAX_MEDIA_TITLE, MAX_MODEL_MEDIA, type ChartKind, type ModelMediaDTO } from "@/lib/brand-catalog/media-core";
import { COLOR_ORDERS, sortColors, type ColorOrder } from "@/lib/brand-catalog/model-core";
import type { SharedColorDTO } from "@/lib/brand-catalog/service";
import type { CatalogStyle } from "@/lib/brand-catalog/types";
import { checkFile, guessMime, mediaThumbUrl, readImageSize, PREVIEW_PX } from "@/lib/profile-media/client";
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
          <img src={mediaThumbUrl(m.id, PREVIEW_PX)} alt={m.title} className="size-full object-contain" loading="lazy" />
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

/** Baslik kalibi: {store_name} = magaza adi (chart stilindeki ad, yoksa Etsy magazasi), {chart_type} = chart turu. */
const CHART_TITLE_TEMPLATE = "{store_name} - {chart_type} Chart";
const CHART_TYPE_NAME: Record<ChartKind, string> = { size: "Size", color: "Color", care: "Care", order: "How to Order", details: "Product Details" };
const CHART_DEFAULT_TITLE: Record<ChartKind, string> = { size: CHART_TITLE_TEMPLATE, color: CHART_TITLE_TEMPLATE, care: CHART_TITLE_TEMPLATE, order: CHART_TITLE_TEMPLATE, details: CHART_TITLE_TEMPLATE };
export function resolveChartTitle(template: string, storeName: string, kind: ChartKind): string {
  const store = storeName.trim();
  let s = template.replace(/\{store_name\}/gi, store).replace(/\{chart_type\}/gi, CHART_TYPE_NAME[kind]);
  // Magaza adi yoksa bastaki/sondaki ayirac kalmasin: " - Size Chart" -> "Size Chart"
  if (!store) s = s.replace(/^\s*[-–|·:]\s*/, "").replace(/\s*[-–|·:]\s*$/, "");
  return s.replace(/\s{2,}/g, " ").trim();
}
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

/** Tum modellerde ayni gorunsun diye tarayicida saklanan chart stili. */
type ChartStyle = {
  palette: string;
  colors: ChartPalette;
  titleFont: string;
  bodyFont: string;
  titleScale: number;
  bodyScale: number;
  bold: boolean;
  radius: number;
  border: boolean;
  ratio: ChartRatio;
  bgOverlay: number;
  logoPos: "top" | "bottom";
  shopName: string;
  slogan: string;
  watermark: boolean;
  diagram: boolean;
  swatch: SwatchShape;
  columns: number;
  logoUrl: string;
  bgUrl: string;
};
const STYLE_KEY = "jvs.chartStyle.v1";
const DEFAULT_STYLE: ChartStyle = {
  palette: "light",
  colors: { ...PALETTES.light },
  titleFont: "Montserrat",
  bodyFont: "Montserrat",
  titleScale: 1,
  bodyScale: 1,
  bold: false,
  radius: 24,
  border: false,
  ratio: "1:1",
  bgOverlay: 0.8,
  logoPos: "top",
  shopName: "",
  slogan: "",
  watermark: false,
  diagram: true,
  swatch: "square",
  columns: 0,
  logoUrl: "",
  bgUrl: "",
};
function loadStyle(): ChartStyle {
  try {
    const raw = window.localStorage.getItem(storageKeyForView(STYLE_KEY, true));
    if (!raw) return DEFAULT_STYLE;
    const v = JSON.parse(raw) as Partial<ChartStyle>;
    return { ...DEFAULT_STYLE, ...v, colors: { ...DEFAULT_STYLE.colors, ...(v.colors ?? {}) } };
  } catch {
    return DEFAULT_STYLE;
  }
}
function saveStyle(s: ChartStyle) {
  try {
    window.localStorage.setItem(storageKeyForView(STYLE_KEY, true), JSON.stringify(s));
  } catch {
    // Kota doluysa (buyuk logo/arka plan) gorseller olmadan sakla.
    try {
      window.localStorage.setItem(storageKeyForView(STYLE_KEY, true), JSON.stringify({ ...s, logoUrl: "", bgUrl: "" }));
    } catch {
      // yok say
    }
  }
}
/** Dosyayi kucultulmus data URL'ye cevirir (localStorage'a sigsin). */
async function fileToDataUrl(file: File, max: number): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL(file.type === "image/jpeg" ? "image/jpeg" : "image/png", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}
const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("image"));
    i.src = src;
  });
function useImage(src: string): HTMLImageElement | null {
  const [img, setImg] = useState<{ src: string; img: HTMLImageElement } | null>(null);
  useEffect(() => {
    if (!src) return;
    let live = true;
    loadImage(src).then((i) => live && setImg({ src, img: i }), () => undefined);
    return () => {
      live = false;
    };
  }, [src]);
  return src && img?.src === src ? img.img : null;
}

/** Google fontu tum agirliklariyla (400-800) yukler; chart basliklari kalin cizilebilsin. */
const fontLinks = new Map<string, Promise<void>>();
async function loadChartFonts(families: string[]): Promise<void> {
  await Promise.all(
    [...new Set(families)].map((fam) => {
      let p = fontLinks.get(fam);
      if (!p) {
        p = new Promise<void>((resolve) => {
          const link = document.createElement("link");
          link.rel = "stylesheet";
          link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam).replace(/%20/g, "+")}:wght@400;500;600;700;800&display=block`;
          link.onload = () => resolve();
          // Tek agirlikli fontlarda (or. Bebas Neue) agirlik listesi reddedilir: duz aile istenir.
          link.onerror = () => {
            link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam).replace(/%20/g, "+")}&display=block`;
            link.onerror = () => resolve();
            link.onload = () => resolve();
          };
          document.head.appendChild(link);
        });
        fontLinks.set(fam, p);
      }
      return p.then(() => Promise.all([400, 500, 600, 700, 800].map((w) => document.fonts.load(`${w} 64px "${fam}"`).catch(() => [])))).then(() => undefined);
    }),
  );
}

const PALETTE_KEYS = Object.keys(PALETTES);
const COLOR_FIELDS: (keyof ChartPalette)[] = ["bg", "text", "muted", "headBg", "headText", "row", "line", "accent"];
type StyleTab = "font" | "color" | "brand" | "layout";

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs">
      <span className="truncate">{label}</span>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-7 w-10 shrink-0 cursor-pointer rounded border bg-transparent" />
    </label>
  );
}

function Slider({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <label className="block space-y-1 text-xs">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="text-muted-foreground tabular-nums">{fmt ? fmt(value) : value}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-primary" />
    </label>
  );
}

function ImagePick({ label, value, onPick, onClear }: { label: string; value: string; onPick: (f: File) => void; onClear: () => void }) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="flex-1">{label}</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {value && <img src={value} alt="" className="size-8 rounded border object-contain" />}
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => (e.target.files?.[0] && onPick(e.target.files[0]), (e.target.value = ""))} />
      <Button size="xs" variant="outline" onClick={() => ref.current?.click()}>
        {t("ctlg.chart.st.pick")}
      </Button>
      {value && (
        <Button size="icon-xs" variant="ghost" aria-label={t("ctlg.chart.st.clear")} onClick={onClear}>
          <X />
        </Button>
      )}
    </div>
  );
}

/** Chart olusturucu: tur sec, icerik ve stil ayarla (yazi, renk, marka, duzen), onizle, modele ekle (PNG, Drive'a). */
/** Chart PNG'sini hedefe yukler (model gorselleri ya da profil sabit fotograflari). Basariysa true. */
export type ChartUpload = (blob: Blob, title: string, size: { width: number; height: number }, kind: ChartKind) => Promise<boolean>;
/** Renk chart'ini (tasarimsiz) bos mockup olarak kaydeder; kutular 0..1 goreli, renk adlariyla. */
export type ChartMockupSave = (blob: Blob, title: string, size: { width: number; height: number }, boxes: DesignBox[]) => Promise<boolean>;

export function ChartDialog({
  open,
  onOpenChange,
  style,
  colors,
  onUpload,
  canAdd,
  storeName,
  picker,
  onSaveMockup,
  sizeModels,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  style: CatalogStyle;
  colors: SharedColorDTO[];
  onUpload: ChartUpload;
  canAdd: boolean;
  storeName: string;
  /** Baslik altinda ek alan (ornegin profilde model secimi) */
  picker?: ReactNode;
  /** Profilde: renk chart'ini bos mockup (baski kutulu) olarak kaydet */
  onSaveMockup?: ChartMockupSave;
  /** Profilde: beden tablosu modele ozel (secilir); diger chart'lar `style`/`colors` (tum modellerin toplami) */
  sizeModels?: { key: string; label: string; style: CatalogStyle }[];
}) {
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
  const [unit, setUnit] = useState<ChartUnit>("both");
  // Bedenler: hepsi acik gelir; isaret kaldirilan beden beden tablosunda ve renk tablosunun beden satirinda yazilmaz.
  const [offSizes, setOffSizes] = useState<Set<string>>(new Set());
  // Beden tablosu: profilde secilen modelin olculeri; renk chart'i ve digerleri: style (toplam)
  const [sizeIdx, setSizeIdx] = useState(0);
  const sizeStyle = kind === "size" && sizeModels?.length ? sizeModels[Math.min(sizeIdx, sizeModels.length - 1)].style : style;
  const sizeSrc = sizeStyle.sizes;
  const chartSizes = useMemo(() => sizeSrc.filter((s) => !offSizes.has(s)), [sizeSrc, offSizes]);
  const [showSleeve, setShowSleeve] = useState(Object.values((sizeModels?.[0]?.style ?? style).sizeChart).some((r) => r.sleeve > 0));
  const [order, setOrder] = useState<ColorOrder>("alpha");
  const [care, setCare] = useState<CareItem[]>(["washCold", "insideOut", "noBleach", "tumbleLow", "noIronPrint", "noDryClean"]);
  const [orderLines, setOrderLines] = useState("Choose your size\nChoose your color\nAdd personalization (if any)\nAdd to cart and check out");
  const [detailLines, setDetailLines] = useState([style.fabric, style.fit, ...style.features.split(/\r?\n|;/)].map((s) => s.trim()).filter(Boolean).join("\n"));
  const [busy, setBusy] = useBusyState(false);
  const [st, setSt] = useState<ChartStyle>(loadStyle);
  const [tab, setTab] = useState<StyleTab>("font");
  const [fontsReady, setFontsReady] = useState(0);
  // Diyalog icerigi portalda sonradan baglanir: kutu state ile izlenir ki baglaninca cizilsin.
  const [preview, setPreview] = useState<HTMLDivElement | null>(null);
  // Renk tablosu tasarim gorseli (bu pencerede tutulur, kaydedilmez)
  const [designUrl, setDesignUrl] = useState("");
  const [designScale, setDesignScale] = useState(1);
  const design = useImage(designUrl);
  const logo = useImage(st.logoUrl);
  const bgImage = useImage(st.bgUrl);

  const set = <K extends keyof ChartStyle>(k: K, v: ChartStyle[K]) => setSt((x) => ({ ...x, [k]: v }));
  useEffect(() => saveStyle(st), [st]);
  useEffect(() => {
    let live = true;
    void loadChartFonts([st.titleFont, st.bodyFont]).then(() => live && setFontsReady((n) => n + 1));
    return () => {
      live = false;
    };
  }, [st.titleFont, st.bodyFont]);

  // Renk tablosu cok renkte kucuk kalmasin: chart basina renk, birden cok chart (sayfa)
  const [perPage, setPerPage] = useState(24);
  const [page, setPage] = useState(0);
  const allColors = useMemo(() => sortColors(colors, order).map((c) => ({ name: c.name, hex: c.hex })), [colors, order]);
  const pages = useMemo(() => {
    const out: (typeof allColors)[] = [];
    for (let i = 0; i < allColors.length; i += perPage) out.push(allColors.slice(i, i + perPage));
    return out.length ? out : [[]];
  }, [allColors, perPage]);
  const pageCount = pages.length;
  const pageIdx = Math.min(page, pageCount - 1);
  const dataFor = useCallback(
    (i: number): ChartData => ({ brand: sizeStyle.brand, code: sizeStyle.style, name: sizeStyle.name, sizes: chartSizes, sizeChart: sizeStyle.sizeChart, colors: kind === "color" ? pages[i] : allColors, colorSizes: kind === "color" ? chartSizes : [] }),
    [sizeStyle, pages, allColors, kind, chartSizes],
  );
  const data: ChartData = useMemo(() => dataFor(pageIdx), [dataFor, pageIdx]);
  const opts: ChartOptions = useMemo(
    () => ({
      title: resolveChartTitle(titles[kind], st.shopName || storeName, kind),
      subtitle: kind === "size" && sizeModels?.length ? [`${sizeStyle.brand} ${sizeStyle.style}`.trim(), sizeStyle.name].filter(Boolean).join(" · ") : subtitle,
      footer: footers[kind],
      theme: "light",
      accent: st.colors.accent,
      unit,
      showSleeve,
      care,
      careLabels: CARE_LABELS_EN,
      lines: (kind === "order" ? orderLines : detailLines).split(/\r?\n/),
      palette: st.colors,
      titleFont: st.titleFont,
      bodyFont: st.bodyFont,
      titleScale: st.titleScale,
      bodyScale: st.bodyScale,
      bold: st.bold,
      radius: st.radius,
      border: st.border,
      ratio: st.ratio,
      bgImage,
      bgOverlay: st.bgOverlay,
      logo,
      logoPos: st.logoPos,
      shopName: st.shopName,
      slogan: st.slogan,
      watermark: st.watermark,
      diagram: st.diagram,
      // Cizim modelin turune gore (tisort, uzun kol, sweatshirt, hoodie, sort); cocuk/bebekte etiket
      garment: diagramKindOf(sizeStyle.kind, sizeStyle.name),
      ageBadge: sizeStyle.ageGroup === "youth" ? "YOUTH" : sizeStyle.ageGroup === "baby" ? "BABY" : "",
      swatch: st.swatch,
      columns: st.columns,
      design: kind === "color" ? design : null,
      designScale,
    }),
    [titles, kind, subtitle, footers, unit, showSleeve, care, orderLines, detailLines, st, logo, bgImage, storeName, design, designScale, sizeModels, sizeStyle],
  );

  /** Cok sayfali renk tablosunda alt nota "1 / 3" eklenir. */
  const optsFor = useCallback((i: number): ChartOptions => (kind === "color" && pageCount > 1 ? { ...opts, footer: [opts.footer, `${i + 1} / ${pageCount}`].filter(Boolean).join("  ·  ") } : opts), [opts, kind, pageCount]);

  useEffect(() => {
    if (!open || !preview) return;
    const c = renderChart(kind, data, optsFor(pageIdx));
    c.className = "h-auto w-full rounded-lg border";
    preview.replaceChildren(c);
  }, [open, preview, kind, data, optsFor, pageIdx, fontsReady]);

  async function add() {
    setBusy(true);
    try {
      const count = kind === "color" ? pageCount : 1;
      const base = resolveChartTitle(titles[kind] || CHART_DEFAULT_TITLE[kind], st.shopName || storeName, kind) || CHART_TYPE_NAME[kind];
      let ok = 0;
      for (let i = 0; i < count; i++) {
        const canvas = renderChart(kind, dataFor(i), optsFor(i));
        const blob = await canvasToPngBlob(canvas);
        if (!(await onUpload(blob, count > 1 ? `${base} ${i + 1}` : base, { width: canvas.width, height: canvas.height }, kind))) break;
        ok++;
      }
      if (ok === count) {
        toast.success(count > 1 ? t("ctlg.chart.addedPages", { name: base, count }) : t("ctlg.media.added", { name: base }));
        onOpenChange(false);
      }
    } finally {
      setBusy(false);
    }
  }

  /** Renk chart'i sayfalarini TASARIMSIZ cizer; her rengin tasarim alani bos mockup baski kutusu olur. */
  async function saveMockup() {
    if (!onSaveMockup) return;
    setBusy(true);
    try {
      const base = resolveChartTitle(titles.color || CHART_DEFAULT_TITLE.color, st.shopName || storeName, "color") || CHART_TYPE_NAME.color;
      let ok = 0;
      for (let i = 0; i < pageCount; i++) {
        const { canvas, boxes } = renderChartWithBoxes("color", dataFor(i), { ...optsFor(i), design: null });
        const blob = await canvasToPngBlob(canvas);
        if (!(await onSaveMockup(blob, pageCount > 1 ? `${base} ${i + 1}` : base, { width: canvas.width, height: canvas.height }, boxes))) break;
        ok++;
      }
      if (ok === pageCount) {
        toast.success(t("ctlg.chart.mockupSaved", { count: ok }));
        onOpenChange(false);
      }
    } finally {
      setBusy(false);
    }
  }

  async function pick(k: "logoUrl" | "bgUrl", f: File) {
    try {
      set(k, await fileToDataUrl(f, k === "logoUrl" ? 600 : 1200));
    } catch {
      toast.error(t("ctlg.chart.st.badImage"));
    }
  }

  const warn = kind === "size" && Object.keys(sizeStyle.sizeChart).length === 0 ? t("ctlg.chart.noSizes") : kind === "color" && colors.length === 0 ? t("ctlg.chart.noColors") : null;
  const fontOptions = GOOGLE_FONTS.map((f) => ({ value: f, label: f }));
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>{t("ctlg.chart.builder")}</DialogTitle>
          <DialogDescription>{t("ctlg.chart.builderHint")}</DialogDescription>
        </DialogHeader>
        {picker}
        <div className="flex flex-wrap gap-1" role="tablist">
          {CHART_KINDS.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={cn("rounded-md px-3 py-1.5 text-sm font-medium", kind === k ? "bg-primary text-primary-foreground" : "bg-muted/60 hover:bg-muted")} data-testid={`chart-kind-${k}`}>
              {t(`ctlg.chart.kinds.${k}`)}
            </button>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-[1fr_24rem]">
          <div ref={setPreview} className="min-w-0 md:sticky md:top-0 md:self-start" data-testid="chart-preview" />
          <div className="space-y-4 text-sm">
            <section className="space-y-3">
              <div className="space-y-1">
                <Label>{t("ctlg.chart.titleLabel")}</Label>
                <Input value={titles[kind]} maxLength={MAX_MEDIA_TITLE} onChange={(e) => setTitles((x) => ({ ...x, [kind]: e.target.value }))} />
                <p className="text-xs text-muted-foreground">{t("ctlg.chart.titleHint")}</p>
                <p className="truncate text-xs" data-testid="chart-title-resolved">→ {resolveChartTitle(titles[kind], st.shopName || storeName, kind) || "—"}</p>
              </div>
              {(kind === "size" || kind === "color") && sizeSrc.length > 0 && (
                <div className="space-y-1" data-testid="chart-sizes">
                  <div className="flex items-center gap-2">
                    <Label>{t("ctlg.chart.sizesLabel")}</Label>
                    <button type="button" className="ml-auto text-xs text-primary hover:underline" onClick={() => setOffSizes(new Set())}>
                      {t("ctlg.chart.sizesAll")}
                    </button>
                    <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => setOffSizes(new Set(sizeSrc))}>
                      {t("ctlg.chart.sizesNone")}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {sizeSrc.map((s) => (
                      <label key={s} className="flex items-center gap-1.5 text-xs">
                        <Checkbox
                          checked={!offSizes.has(s)}
                          onCheckedChange={(v) =>
                            setOffSizes((x) => {
                              const n = new Set(x);
                              if (v === true) n.delete(s);
                              else n.add(s);
                              return n;
                            })
                          }
                        />
                        {s}
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">{kind === "color" ? t("ctlg.chart.sizesColorHint") : t("ctlg.chart.sizesSizeHint")}</p>
                </div>
              )}
              <div className="space-y-1">
                <Label>{t("ctlg.chart.subtitle")}</Label>
                <Input value={subtitle} maxLength={120} onChange={(e) => setSubtitle(e.target.value)} />
              </div>
              {kind === "size" && sizeModels && sizeModels.length > 1 && (
                <div className="space-y-1" data-testid="chart-size-model">
                  <Label>{t("ctlg.chart.modelPick")}</Label>
                  <SingleSelect value={String(sizeIdx)} onChange={(v) => (setSizeIdx(Number(v) || 0), setOffSizes(new Set()))} options={sizeModels.map((m, i) => ({ value: String(i), label: m.label }))} />
                  <p className="text-xs text-muted-foreground">{t("ctlg.chart.sizePerModel")}</p>
                </div>
              )}
              {kind === "size" && (
                <>
                  <div className="space-y-1">
                    <Label>{t("ctlg.chart.unit")}</Label>
                    <SingleSelect value={unit} onChange={(v) => setUnit(v as ChartUnit)} options={(["both", "in", "cm"] as const).map((v) => ({ value: v, label: t(`ctlg.chart.units.${v}`) }))} />
                  </div>
                  <label className="flex items-center gap-2">
                    <Checkbox checked={showSleeve} onCheckedChange={(v) => setShowSleeve(v === true)} /> {t("ctlg.chart.sleeve")}
                  </label>
                  <label className="flex items-center gap-2">
                    <Checkbox checked={st.diagram} onCheckedChange={(v) => set("diagram", v === true)} data-testid="chart-diagram" /> {t("ctlg.chart.st.diagram")}
                  </label>
                </>
              )}
              {kind === "color" && (
                <>
                  <div className="space-y-1">
                    <Label>{t("ctlg.chart.order")}</Label>
                    <SingleSelect value={order} onChange={(v) => setOrder(v as ColorOrder)} options={COLOR_ORDERS.map((o) => ({ value: o, label: t(`ctlg.order.${o}`) }))} />
                  </div>
                  <div className="space-y-1.5 rounded-lg border p-2" data-testid="chart-design">
                    <ImagePick
                      label={t("ctlg.chart.design")}
                      value={designUrl}
                      onPick={(f) =>
                        void fileToDataUrl(f, 1000)
                          .then((u) => {
                            setDesignUrl(u);
                            if (st.swatch !== "tee") set("swatch", "tee");
                          })
                          .catch(() => toast.error(t("ctlg.chart.st.badImage")))
                      }
                      onClear={() => setDesignUrl("")}
                    />
                    {designUrl && <Slider label={t("ctlg.chart.designSize")} value={designScale} min={0.5} max={1.5} step={0.05} onChange={setDesignScale} fmt={pct} />}
                    <p className="text-xs text-muted-foreground">{t("ctlg.chart.designHint")}</p>
                  </div>
                  {onSaveMockup && (
                    <div className="space-y-1.5 rounded-lg border border-primary/40 bg-primary/5 p-2" data-testid="chart-save-mockup">
                      <p className="text-xs">{t("ctlg.chart.mockupHint")}</p>
                      <Button type="button" size="sm" variant="outline" disabled={busy || !canAdd || perPage > MAX_PRINT_AREAS || allColors.length === 0} onClick={() => void saveMockup()}>
                        {busy ? <Loader2 className="animate-spin" /> : <ImagePlus />} {t("ctlg.chart.mockupSave", { count: pageCount })}
                      </Button>
                      {perPage > MAX_PRINT_AREAS && <p className="text-xs text-amber-600">{t("ctlg.chart.mockupTooMany", { max: MAX_PRINT_AREAS })}</p>}
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label>{t("ctlg.chart.perPage")}</Label>
                    <SingleSelect value={String(perPage)} onChange={(v) => (setPerPage(Number(v) || 24), setPage(0))} options={[5, 9, 12, 16, 20, 24, 30, 36, 48, 999].map((n) => ({ value: String(n), label: n === 999 ? t("ctlg.chart.allOnOne") : String(n) }))} />
                    <p className="text-xs text-muted-foreground">{t("ctlg.chart.pagesInfo", { colors: allColors.length, pages: pageCount })}</p>
                  </div>
                  {pageCount > 1 && (
                    <div className="flex items-center gap-2" data-testid="chart-pages">
                      <Button size="xs" variant="outline" disabled={pageIdx === 0} onClick={() => setPage(pageIdx - 1)}>
                        ←
                      </Button>
                      <span className="text-xs tabular-nums">{pageIdx + 1} / {pageCount}</span>
                      <Button size="xs" variant="outline" disabled={pageIdx >= pageCount - 1} onClick={() => setPage(pageIdx + 1)}>
                        →
                      </Button>
                    </div>
                  )}
                </>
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
            </section>

            <section className="space-y-3 rounded-xl border p-3" data-testid="chart-style">
              <div className="flex items-center justify-between">
                <p className="font-medium">{t("ctlg.chart.st.title")}</p>
                <Button size="xs" variant="ghost" onClick={() => setSt(DEFAULT_STYLE)}>
                  {t("ctlg.chart.st.reset")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t("ctlg.chart.st.hint")}</p>
              <div className="grid grid-cols-4 gap-1" role="tablist">
                {(["font", "color", "brand", "layout"] as const).map((k) => (
                  <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("rounded-md px-2 py-1 text-xs font-medium", tab === k ? "bg-secondary text-secondary-foreground ring-1 ring-border" : "text-muted-foreground hover:bg-muted")} data-testid={`chart-tab-${k}`}>
                    {t(`ctlg.chart.st.tabs.${k}`)}
                  </button>
                ))}
              </div>

              {tab === "font" && (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-xs">{t("ctlg.chart.st.titleFont")}</Label>
                    <SingleSelect value={st.titleFont} onChange={(v) => set("titleFont", v)} options={fontOptions} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t("ctlg.chart.st.bodyFont")}</Label>
                    <SingleSelect value={st.bodyFont} onChange={(v) => set("bodyFont", v)} options={fontOptions} />
                  </div>
                  <Slider label={t("ctlg.chart.st.titleSize")} value={st.titleScale} min={0.6} max={1.5} step={0.05} onChange={(v) => set("titleScale", v)} fmt={pct} />
                  <Slider label={t("ctlg.chart.st.bodySize")} value={st.bodyScale} min={0.6} max={1.5} step={0.05} onChange={(v) => set("bodyScale", v)} fmt={pct} />
                  <label className="flex items-center gap-2 text-xs">
                    <Checkbox checked={st.bold} onCheckedChange={(v) => set("bold", v === true)} /> {t("ctlg.chart.st.bold")}
                  </label>
                </div>
              )}

              {tab === "color" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {PALETTE_KEYS.map((k) => (
                      <button
                        key={k}
                        type="button"
                        title={t(`ctlg.chart.st.palettes.${k}` as TranslationKey)}
                        onClick={() => setSt((x) => ({ ...x, palette: k, colors: { ...PALETTES[k] } }))}
                        className={cn("flex h-8 w-12 overflow-hidden rounded-md border", st.palette === k && "ring-2 ring-primary ring-offset-1")}
                        data-testid={`chart-palette-${k}`}
                      >
                        <span className="flex-1" style={{ background: PALETTES[k].bg }} />
                        <span className="flex-1" style={{ background: PALETTES[k].headBg }} />
                        <span className="flex-1" style={{ background: PALETTES[k].text }} />
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                    {COLOR_FIELDS.map((f) => (
                      <ColorField key={f} label={t(`ctlg.chart.st.c.${f}` as TranslationKey)} value={st.colors[f]} onChange={(v) => setSt((x) => ({ ...x, palette: "custom", colors: { ...x.colors, [f]: v } }))} />
                    ))}
                  </div>
                  <ImagePick label={t("ctlg.chart.st.bgImage")} value={st.bgUrl} onPick={(f) => void pick("bgUrl", f)} onClear={() => set("bgUrl", "")} />
                  {st.bgUrl && <Slider label={t("ctlg.chart.st.bgOverlay")} value={st.bgOverlay} min={0} max={1} step={0.05} onChange={(v) => set("bgOverlay", v)} fmt={pct} />}
                  <Slider label={t("ctlg.chart.st.radius")} value={st.radius} min={0} max={80} step={2} onChange={(v) => set("radius", v)} />
                  <label className="flex items-center gap-2 text-xs">
                    <Checkbox checked={st.border} onCheckedChange={(v) => set("border", v === true)} /> {t("ctlg.chart.st.border")}
                  </label>
                </div>
              )}

              {tab === "brand" && (
                <div className="space-y-3">
                  <ImagePick label={t("ctlg.chart.st.logo")} value={st.logoUrl} onPick={(f) => void pick("logoUrl", f)} onClear={() => set("logoUrl", "")} />
                  <div className="space-y-1">
                    <Label className="text-xs">{t("ctlg.chart.st.shopName")}</Label>
                    <Input value={st.shopName} maxLength={40} onChange={(e) => set("shopName", e.target.value)} data-testid="chart-shop" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t("ctlg.chart.st.slogan")}</Label>
                    <Input value={st.slogan} maxLength={80} onChange={(e) => set("slogan", e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t("ctlg.chart.st.logoPos")}</Label>
                    <SingleSelect value={st.logoPos} onChange={(v) => set("logoPos", v as "top" | "bottom")} options={(["top", "bottom"] as const).map((v) => ({ value: v, label: t(`ctlg.chart.st.pos.${v}`) }))} />
                  </div>
                  <label className="flex items-center gap-2 text-xs">
                    <Checkbox checked={st.watermark} disabled={!st.shopName.trim()} onCheckedChange={(v) => set("watermark", v === true)} /> {t("ctlg.chart.st.watermark")}
                  </label>
                </div>
              )}

              {tab === "layout" && (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-xs">{t("ctlg.chart.st.ratio")}</Label>
                    <div className="grid grid-cols-3 gap-1">
                      {(["1:1", "4:5", "3:4"] as const).map((r) => (
                        <button key={r} type="button" onClick={() => set("ratio", r)} className={cn("rounded-md border px-2 py-1 text-xs", st.ratio === r && "border-primary bg-primary/10 font-medium")} data-testid={`chart-ratio-${r}`}>
                          {r} · 2000×{ratioHeight(r)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t("ctlg.chart.st.swatch")}</Label>
                    <SingleSelect value={st.swatch} onChange={(v) => set("swatch", v as SwatchShape)} options={(["square", "circle", "tee"] as const).map((v) => ({ value: v, label: t(`ctlg.chart.st.shape.${v}`) }))} />
                  </div>
                  <Slider label={t("ctlg.chart.st.columns")} value={st.columns} min={0} max={8} step={1} onChange={(v) => set("columns", v)} fmt={(v) => (v === 0 ? t("ctlg.chart.st.auto") : String(v))} />
                  <p className="text-xs text-muted-foreground">{t("ctlg.chart.st.columnsHint")}</p>
                </div>
              )}
            </section>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("st.drive.cancel")}
          </Button>
          <Button onClick={() => void add()} busy={busy} disabled={busy || !canAdd || !titles[kind].trim()} title={canAdd ? undefined : t("ctlg.media.noDrive")} data-testid="chart-add">
            {busy ? <Loader2 className="animate-spin" /> : <ImagePlus />} {t("ctlg.chart.addToModel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Model sayfasi: sabit gorseller (kart). Yukle (ad ver -> dosya adi), chart olustur, ad degistir, sirala, ilana ekle, sil. */
export function ModelMedia({ style, colors, initial, driveConnected, storeName = "" }: { style: CatalogStyle; colors: SharedColorDTO[]; initial: ModelMediaDTO[]; driveConnected: boolean; storeName?: string }) {
  const t = useT();
  const [list, setList] = useState(initial);
  const [busy, setBusy] = useBusyState(false);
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
          <Button size="sm" busy={busy} disabled={busy || full} onClick={() => setChartOpen(true)} data-testid="chart-open">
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
      {chartOpen && (
        <ChartDialog
          open
          onOpenChange={setChartOpen}
          style={style}
          colors={colors}
          canAdd={driveConnected}
          storeName={storeName}
          onUpload={async (blob, title, size, kind) => {
            const list = await uploadBlob(style.key, blob, "image/png", title, size, kind);
            if (list) setList(list);
            return list !== null;
          }}
        />
      )}
    </Card>
  );
}

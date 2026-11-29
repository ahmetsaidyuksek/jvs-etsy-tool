"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import type { Canvas as FabricCanvas, FabricObject } from "fabric";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bold,
  Copy,
  Download,
  FolderUp,
  Italic,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from "lucide-react";
import { deleteFontAction, duplicateTemplateAction, saveTemplateAction, suggestLayoutAction, uploadFontAction } from "@/app/(dashboard)/studyo/actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SingleSelect } from "@/components/profiles/multi-select";
import { downloadBlob, zipBlobs } from "@/lib/imgtrim/browser";
import { useT } from "@/lib/i18n/client";
import { canvasToPng, composeTemplate, ensureFonts, loadArtwork, renderTextLayer } from "@/lib/studio/editor-render";
import { exportDesignsAsSku } from "@/lib/studio/export-sku";
import { VARIANT_INK, VARIANTS, autoSamples, type SpecSample, type Variant } from "@/lib/studio/prompt-core";
import {
  DEFAULT_SHADOW,
  DEFAULT_STROKE,
  GOOGLE_FONTS,
  PREVIEW_BG,
  fileNameFor,
  newTextLayer,
  parseOrderLines,
  token,
  tooLong,
  type ImageLayer,
  type Layer,
  type TemplateData,
  type TextLayer,
} from "@/lib/studio/template-core";
import type { TemplateDTO } from "@/lib/studio/templates";
import { cn } from "@/lib/utils";

type Font = { id: string; family: string };
type Section = { id: string; name: string; code: string };
type PromptOption = { id: string; title: string };

const VARIANT_DOT: Record<Variant, string> = { dark: "bg-white border-neutral-400", light: "bg-neutral-900", neutral: "bg-neutral-400" };

/** Ekran tuvali genisligi (px) */
const MAX_VIEW = 640;

function NumberField({ label, value, onChange, step = 1, min, max }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number }) {
  return (
    <label className="space-y-1 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <Input className="h-8" type="number" step={step} min={min} max={max} value={Math.round(value * 100) / 100} onChange={(e) => onChange(Number(e.target.value) || 0)} />
    </label>
  );
}

/** Varyant renkleri: uc renk secici (aktif varyant vurgulu) + "hepsine uygula". */
function VariantColorPicker({ label, value, onChange, active }: { label: string; value: Record<Variant, string>; onChange: (v: Record<Variant, string>) => void; active: Variant }) {
  const t = useT();
  return (
    <div className="space-y-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1.5">
        {VARIANTS.map((v) => (
          <label key={v} className={cn("flex items-center gap-1 rounded-md border px-1 py-0.5", v === active && "border-primary")} title={t(`studio.variant.${v}`)}>
            <span className={cn("inline-block size-2 rounded-full border", VARIANT_DOT[v])} />
            <input type="color" value={value[v].slice(0, 7).toLowerCase()} onChange={(e) => onChange({ ...value, [v]: e.target.value.toUpperCase() })} className="size-6 cursor-pointer border-0 bg-transparent p-0" />
          </label>
        ))}
        <Button size="icon-xs" variant="ghost" title={t("studio.tpl.colorToAll")} aria-label={t("studio.tpl.colorToAll")} onClick={() => onChange({ dark: value[active], light: value[active], neutral: value[active] })}>
          <Copy />
        </Button>
      </div>
    </div>
  );
}

/**
 * Kisisellestirme sablonu duzenleyicisi: resim (yapay zeka) + duzenlenebilir yazi katmanlari.
 * Tuval etkilesimi Fabric.js; yazi ve resim cizimi editor-render (onizleme = baski dosyasi).
 */
export function TemplateEditor({ template, fonts: initialFonts, sections, prompts }: { template: TemplateDTO; fonts: Font[]; sections: Section[]; prompts: PromptOption[] }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [data, setData] = useState<TemplateData>(() => ({ name: template.name, width: template.width, height: template.height, images: template.images, layers: template.layers, fields: template.fields, samples: template.samples }));
  const [dirty, setDirty] = useState(false);
  const firstVariant = VARIANTS.find((v) => template.images[v]) ?? "dark";
  const [variant, setVariant] = useState<Variant>(firstVariant);
  const [values, setValues] = useState<Record<string, string>>(() => template.samples[0] ?? Object.fromEntries(template.fields.map((f) => [f.placeholder, f.example])));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showShirt, setShowShirt] = useState(true);
  const [removeBg, setRemoveBg] = useState(true);
  const [tolerance, setTolerance] = useState(38);
  const [fonts, setFonts] = useState<Font[]>(initialFonts);
  const [artwork, setArtwork] = useState<HTMLCanvasElement | null>(null);
  const [artError, setArtError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<"samples" | "order" | "bulk" | "etsy" | "copy">("samples");
  const [orderValues, setOrderValues] = useState<Record<string, string>>({});
  const [bulkText, setBulkText] = useState("");
  const [outVariants, setOutVariants] = useState<Set<Variant>>(() => { const has = VARIANTS.filter((v) => template.images[v]); return new Set(has.length ? has : (["dark"] as Variant[])); });
  const [sectionId, setSectionId] = useState(sections[0]?.id ?? "");
  const [copyTarget, setCopyTarget] = useState(prompts[0]?.id ?? "");

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasElRef = useRef<HTMLCanvasElement>(null);
  const fabricRef = useRef<FabricCanvas | null>(null);
  const objLayer = useRef(new WeakMap<FabricObject, { id: string; rasterScale: number }>());
  const dataRef = useRef(data);
  dataRef.current = data;
  const [viewW, setViewW] = useState(MAX_VIEW);
  const zoom = viewW / data.width;

  const selected = data.layers.find((l) => l.id === selectedId) ?? null;
  const allFamilies = useMemo(() => [...GOOGLE_FONTS, ...fonts.map((f) => f.family)], [fonts]);

  const update = useCallback((fn: (d: TemplateData) => TemplateData) => {
    setData((d) => fn(d));
    setDirty(true);
  }, []);
  const patchLayer = useCallback((id: string, p: Partial<TextLayer> | Partial<ImageLayer>) => update((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id ? ({ ...l, ...p } as Layer) : l)) })), [update]);

  // Ekran genisligi
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewW(Math.max(240, Math.min(MAX_VIEW, el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Resim (varyant)
  useEffect(() => {
    const id = data.images[variant];
    let alive = true;
    const run = async () => {
      setArtError(null);
      if (!id) {
        setArtwork(null);
        return;
      }
      try {
        const c = await loadArtwork(id, variant, { tolerance, removeBg });
        if (alive) setArtwork(c);
      } catch (err) {
        if (alive) {
          setArtwork(null);
          setArtError(err instanceof Error ? err.message : String(err));
        }
      }
    };
    void run();
    return () => {
      alive = false;
    };
  }, [data.images, variant, tolerance, removeBg]);

  // Fabric tuvali (bir kez)
  useEffect(() => {
    let disposed = false;
    void import("fabric").then(({ Canvas }) => {
      if (disposed || !canvasElRef.current) return;
      const c = new Canvas(canvasElRef.current, { preserveObjectStacking: true, uniformScaling: true, selection: false });
      fabricRef.current = c;
      c.on("selection:created", (e) => setSelectedId(objLayer.current.get(e.selected[0])?.id ?? null));
      c.on("selection:updated", (e) => setSelectedId(objLayer.current.get(e.selected[0])?.id ?? null));
      c.on("selection:cleared", () => setSelectedId(null));
      c.on("object:modified", (e) => {
        const o = e.target;
        const meta = o ? objLayer.current.get(o) : undefined;
        if (!o || !meta) return;
        const layer = dataRef.current.layers.find((l) => l.id === meta.id);
        if (!layer) return;
        const k = (o.scaleX ?? 1) * meta.rasterScale;
        if (layer.kind === "image") {
          patchLayer(layer.id, { left: o.left, top: o.top, angle: o.angle, width: (o.width ?? 1) * (o.scaleX ?? 1) });
        } else {
          patchLayer(layer.id, {
            left: o.left,
            top: o.top,
            angle: o.angle,
            fontSize: Math.max(8, layer.fontSize * k),
            width: layer.width * k,
            stroke: layer.stroke ? { ...layer.stroke, width: layer.stroke.width * k } : null,
            shadow: layer.shadow ? { ...layer.shadow, blur: layer.shadow.blur * k, offsetX: layer.shadow.offsetX * k, offsetY: layer.shadow.offsetY * k } : null,
          });
        }
      });
    });
    return () => {
      disposed = true;
      void fabricRef.current?.dispose();
      fabricRef.current = null;
    };
  }, [patchLayer]);

  // Sahneyi yeniden kur (katmanlar, varyant, degerler, resim degisince)
  useEffect(() => {
    const id = setTimeout(() => {
      void (async () => {
        const c = fabricRef.current;
        if (!c) return;
        const { FabricImage } = await import("fabric");
        const d = dataRef.current;
        await ensureFonts(d.layers.filter((l): l is TextLayer => l.kind === "text").map((l) => l.fontFamily), fonts);
        const z = viewW / d.width;
        c.setDimensions({ width: viewW, height: Math.round(d.height * z) });
        c.setZoom(z);
        c.backgroundColor = showShirt ? PREVIEW_BG[variant] : "";
        const keepId = selectedId;
        c.discardActiveObject();
        c.remove(...c.getObjects());
        const rasterScale = Math.min(1, z * 2.5);
        let toSelect: FabricObject | null = null;
        for (const l of d.layers) {
          let obj: FabricObject;
          if (l.kind === "image") {
            if (!artwork) continue;
            obj = new FabricImage(artwork, { left: l.left, top: l.top, angle: l.angle, opacity: l.opacity, originX: "center", originY: "center", scaleX: l.width / artwork.width, scaleY: l.width / artwork.width });
            objLayer.current.set(obj, { id: l.id, rasterScale: 1 });
          } else {
            const r = renderTextLayer(l, variant, values, rasterScale);
            obj = new FabricImage(r.canvas, { left: l.left, top: l.top, angle: l.angle, originX: "center", originY: "center", scaleX: 1 / rasterScale, scaleY: 1 / rasterScale });
            objLayer.current.set(obj, { id: l.id, rasterScale });
          }
          obj.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false });
          obj.set({ borderColor: "#E07A3F", cornerColor: "#E07A3F", cornerSize: 10, transparentCorners: false, lockSkewingX: true, lockSkewingY: true });
          c.add(obj);
          if (l.id === keepId) toSelect = obj;
        }
        if (toSelect) c.setActiveObject(toSelect);
        c.requestRenderAll();
      })();
    }, 80);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, variant, values, artwork, viewW, showShirt, fonts]);

  // Ctrl+S
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  // Kaydedilmemis degisiklik uyarisi
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  function save() {
    start(async () => {
      const r = await saveTemplateAction(template.id, dataRef.current);
      if (!r.ok) return void toast.error(r.error);
      setDirty(false);
      toast.success(t("studio.tpl.saved"));
    });
  }

  function suggest() {
    if (dirty && !window.confirm(t("studio.tpl.suggestConfirm"))) return;
    start(async () => {
      const r = await suggestLayoutAction(template.id);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("studio.tpl.suggested", { count: r.data }));
      setDirty(false);
      router.refresh();
    });
  }

  // --- Katman islemleri -------------------------------------------------------------------------------------
  const addText = (text: string) => {
    const l = newTextLayer({ text, top: data.height * 0.8 }, data);
    update((d) => ({ ...d, layers: [...d.layers, l] }));
    setSelectedId(l.id);
  };
  const move = (id: string, dir: -1 | 1) =>
    update((d) => {
      const i = d.layers.findIndex((l) => l.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= d.layers.length) return d;
      const layers = [...d.layers];
      [layers[i], layers[j]] = [layers[j], layers[i]];
      return { ...d, layers };
    });
  const remove = (id: string) => {
    update((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== id) }));
    setSelectedId(null);
  };
  const center = (axis: "x" | "y") => selected && patchLayer(selected.id, axis === "x" ? { left: data.width / 2 } : { top: data.height / 2 });

  // --- Fontlar ----------------------------------------------------------------------------------------------
  async function uploadFont(file: File) {
    const family = window.prompt(t("studio.tpl.fontNamePrompt"), file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
    if (!family) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    setBusy(t("studio.tpl.uploadingFont"));
    const r = await uploadFontAction(family, file.name, btoa(bin));
    setBusy(null);
    if (!r.ok) return void toast.error(r.error);
    setFonts((f) => [...f, r.data].sort((a, b) => a.family.localeCompare(b.family)));
    if (selected?.kind === "text") patchLayer(selected.id, { fontFamily: r.data.family });
    toast.success(t("studio.tpl.fontAdded", { name: r.data.family }));
  }

  // --- Ciktilar ---------------------------------------------------------------------------------------------
  async function renderPng(v: Variant, vals: Record<string, string>): Promise<Blob> {
    const id = data.images[v];
    const art = id ? await loadArtwork(id, v, { tolerance, removeBg }) : null;
    await ensureFonts(data.layers.filter((l): l is TextLayer => l.kind === "text").map((l) => l.fontFamily), fonts);
    return canvasToPng(await composeTemplate(data, v, vals, { artwork: art }));
  }

  async function runMany(jobs: { v: Variant; vals: Record<string, string>; name: string }[], zipName: string) {
    const files: { name: string; blob: Blob }[] = [];
    for (let i = 0; i < jobs.length; i++) {
      setBusy(t("studio.clean.working", { done: i + 1, total: jobs.length }));
      try {
        files.push({ name: jobs[i].name, blob: await renderPng(jobs[i].v, jobs[i].vals) });
      } catch (err) {
        toast.error(`${jobs[i].name}: ${err instanceof Error ? err.message : err}`);
      }
    }
    setBusy(null);
    if (files.length === 1) downloadBlob(files[0].blob, files[0].name);
    else if (files.length > 1) downloadBlob(await zipBlobs(files), zipName);
  }

  // Gorselsiz (yalnizca yazi) sablonda her varyant disa aktarilabilir.
  const textOnly = !VARIANTS.some((v) => data.images[v]);
  const outChoices = VARIANTS.filter((v) => textOnly || data.images[v]);
  const variantsOut = outChoices.filter((v) => outVariants.has(v));
  const baseName = fileNameFor({ n: data.name }, "sablon");

  const sampleJobs = () => data.samples.flatMap((s) => variantsOut.map((v) => ({ v, vals: s, name: `${baseName}-${fileNameFor(s)}-${v}.png` })));

  async function exportSection() {
    if (!sectionId) return;
    const sample = data.samples[0] ?? values;
    const designs = [];
    for (const v of variantsOut) {
      setBusy(t("studio.clean.exporting", { done: designs.length + 1, total: variantsOut.length }));
      designs.push({ blob: await renderPng(v, sample), inkTone: VARIANT_INK[v], name: `${baseName}-${fileNameFor(sample)}-${v}.png` });
    }
    try {
      setBusy(t("studio.clean.exporting", { done: variantsOut.length, total: variantsOut.length }));
      const r = await exportDesignsAsSku(sectionId, template.id, designs);
      toast.success(t("studio.tpl.exported", { code: r.code ?? "" }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function copyTo() {
    start(async () => {
      const r = await duplicateTemplateAction(template.id, copyTarget || null);
      if (!r.ok) return void toast.error(r.error);
      router.push(`/studyo/sablonlar/${r.data}`);
    });
  }

  const orderRows = useMemo(() => parseOrderLines(bulkText, data.fields), [bulkText, data.fields]);
  const fieldLong = tooLong(orderValues, data.fields);

  // --- Arayuz -----------------------------------------------------------------------------------------------
  const text = selected?.kind === "text" ? selected : null;
  const image = selected?.kind === "image" ? selected : null;

  return (
    <div className="space-y-4" data-testid="template-editor">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/studyo/sablonlar" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
          <ArrowLeft /> {t("studio.tpl.back")}
        </Link>
        <Input className="h-8 w-72 font-medium" value={data.name} maxLength={80} onChange={(e) => update((d) => ({ ...d, name: e.target.value }))} aria-label={t("studio.spec.name")} />
        {dirty && <Badge variant="outline">{t("studio.tpl.unsaved")}</Badge>}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={pending} onClick={suggest}>
            <Sparkles /> {t("studio.tpl.suggest")}
          </Button>
          <Button size="sm" disabled={pending} onClick={save} data-testid="template-save">
            {pending ? <Loader2 className="animate-spin" /> : <Save />} {t("ctlg.model.save")}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[15rem_minmax(0,1fr)_20rem]">
        {/* Katmanlar */}
        <Card className="self-start">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{t("studio.tpl.layers")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <ul className="space-y-1">
              {[...data.layers].reverse().map((l) => (
                <li key={l.id}>
                  <button type="button" onClick={() => setSelectedId(l.id)} className={cn("flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-xs", selectedId === l.id && "border-primary bg-primary/10")}>
                    {l.kind === "text" ? <Type className="size-3.5 shrink-0" /> : <span className="size-3.5 shrink-0 rounded-sm bg-muted-foreground/40" />}
                    <span className="min-w-0 flex-1 truncate">{l.kind === "text" ? l.text || "—" : t("studio.tpl.artwork")}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="space-y-1 border-t pt-2">
              <p className="text-xs text-muted-foreground">{t("studio.tpl.addField")}</p>
              <div className="flex flex-wrap gap-1">
                {data.fields.map((f) => (
                  <button key={f.placeholder} type="button" onClick={() => addText(token(f.placeholder))} className="rounded-full border px-2 py-0.5 font-mono text-[11px] hover:bg-muted">
                    + {f.placeholder}
                  </button>
                ))}
              </div>
              <Button size="xs" variant="outline" className="w-full" onClick={() => addText(t("studio.tpl.newText"))}>
                <Plus /> {t("studio.tpl.addText")}
              </Button>
            </div>
            <div className="space-y-1.5 border-t pt-2 text-xs">
              <label className="flex items-center gap-2">
                <Checkbox checked={removeBg} onCheckedChange={(v) => setRemoveBg(v === true)} /> {t("studio.tpl.removeBg")}
              </label>
              {removeBg && (
                <label className="block space-y-1">
                  <span className="text-muted-foreground">{t("studio.clean.tolerance")}: {tolerance}</span>
                  <input type="range" min={5} max={120} value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} className="w-full" />
                </label>
              )}
              <label className="flex items-center gap-2">
                <Checkbox checked={showShirt} onCheckedChange={(v) => setShowShirt(v === true)} /> {t("studio.tpl.showShirt")}
              </label>
            </div>
          </CardContent>
        </Card>

        {/* Tuval */}
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {VARIANTS.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={variant === v}
                disabled={!data.images[v]}
                onClick={() => setVariant(v)}
                className={cn("flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium disabled:opacity-40", variant === v ? "border-primary bg-primary/10" : "hover:bg-muted")}
              >
                <span className={cn("inline-block size-2.5 rounded-full border", VARIANT_DOT[v])} /> {t(`studio.variant.${v}`)}
              </button>
            ))}
            <span className="ml-auto text-xs text-muted-foreground tabular-nums">
              {data.width}×{data.height} px · 300 ppi · {Math.round(zoom * 100)}%
            </span>
          </div>
          <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/30 p-2">
            <span className="text-xs text-muted-foreground">{t("studio.tpl.previewValues")}</span>
            {data.fields.map((f) => (
              <label key={f.placeholder} className="space-y-0.5 text-xs">
                <span className="font-mono text-[10px] text-muted-foreground">{f.placeholder}</span>
                <Input className={cn("h-7 w-32", (values[f.placeholder] ?? "").length > f.maxChars && "border-amber-500")} value={values[f.placeholder] ?? ""} onChange={(e) => setValues((x) => ({ ...x, [f.placeholder]: e.target.value }))} />
              </label>
            ))}
            {data.samples.length > 0 && (
              <SingleSelect className="w-44" value="" onChange={(v) => v !== "" && setValues(data.samples[Number(v)])} options={[{ value: "", label: t("studio.tpl.pickSample") }, ...data.samples.map((s, i) => ({ value: String(i), label: Object.values(s).join(" · ") }))]} />
            )}
          </div>
          <div ref={wrapRef} className="relative overflow-hidden rounded-xl border bg-[repeating-conic-gradient(#e5e5e5_0_25%,#fff_0_50%)] bg-[length:20px_20px]">
            <canvas ref={canvasElRef} />
            {!data.images[variant] && <p className="absolute inset-x-0 top-2 text-center text-xs text-amber-700">{t("studio.tpl.noVariantImage")}</p>}
            {artError && <p className="absolute inset-x-0 bottom-2 text-center text-xs text-destructive">{artError}</p>}
          </div>
          <p className="text-xs text-muted-foreground">{t("studio.tpl.canvasHint")}</p>
        </div>

        {/* Ozellikler */}
        <Card className="self-start">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{selected ? (text ? t("studio.tpl.textProps") : t("studio.tpl.artwork")) : t("studio.tpl.pickLayer")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {selected && (
              <div className="flex flex-wrap gap-1">
                <Button size="icon-xs" variant="outline" title={t("studio.tpl.centerX")} aria-label={t("studio.tpl.centerX")} onClick={() => center("x")}>
                  <AlignCenterVertical />
                </Button>
                <Button size="icon-xs" variant="outline" title={t("studio.tpl.centerY")} aria-label={t("studio.tpl.centerY")} onClick={() => center("y")}>
                  <AlignCenterHorizontal />
                </Button>
                <Button size="icon-xs" variant="outline" title={t("studio.tpl.forward")} aria-label={t("studio.tpl.forward")} onClick={() => move(selected.id, 1)}>
                  <ArrowUp />
                </Button>
                <Button size="icon-xs" variant="outline" title={t("studio.tpl.backward")} aria-label={t("studio.tpl.backward")} onClick={() => move(selected.id, -1)}>
                  <ArrowDown />
                </Button>
                <Button size="icon-xs" variant="ghost" className="ml-auto text-destructive" aria-label={t("ctlg.delete")} onClick={() => remove(selected.id)}>
                  <Trash2 />
                </Button>
              </div>
            )}
            {text && (
              <>
                <div className="space-y-1">
                  <Textarea rows={2} value={text.text} maxLength={300} onChange={(e) => patchLayer(text.id, { text: e.target.value })} />
                  <div className="flex flex-wrap gap-1">
                    {data.fields.map((f) => (
                      <button key={f.placeholder} type="button" onClick={() => patchLayer(text.id, { text: `${text.text}${token(f.placeholder)}` })} className="rounded border px-1.5 font-mono text-[10px] hover:bg-muted">
                        {token(f.placeholder)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground">{t("studio.tpl.font")}</span>
                  <SingleSelect value={text.fontFamily} onChange={(v) => patchLayer(text.id, { fontFamily: v })} options={allFamilies.map((f) => ({ value: f, label: fonts.some((x) => x.family === f) ? `${f} ★` : f }))} />
                  <div className="flex items-center gap-1">
                    <label className={cn(buttonVariants({ size: "xs", variant: "outline" }), "cursor-pointer")}>
                      <Upload /> {t("studio.tpl.uploadFont")}
                      <input type="file" accept=".ttf,.otf,.woff,.woff2" className="hidden" onChange={(e) => e.target.files?.[0] && void uploadFont(e.target.files[0])} />
                    </label>
                    {fonts.some((f) => f.family === text.fontFamily) && (
                      <Button
                        size="xs"
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => {
                          const f = fonts.find((x) => x.family === text.fontFamily);
                          if (f && window.confirm(t("studio.tpl.deleteFontConfirm", { name: f.family }))) void deleteFontAction(f.id).then(() => setFonts((x) => x.filter((y) => y.id !== f.id)));
                        }}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-1">
                  <Button size="icon-xs" variant={text.fontWeight === "bold" ? "default" : "outline"} aria-label="Bold" onClick={() => patchLayer(text.id, { fontWeight: text.fontWeight === "bold" ? "normal" : "bold" })}>
                    <Bold />
                  </Button>
                  <Button size="icon-xs" variant={text.italic ? "default" : "outline"} aria-label="Italic" onClick={() => patchLayer(text.id, { italic: !text.italic })}>
                    <Italic />
                  </Button>
                  <Button size="xs" variant={text.uppercase ? "default" : "outline"} onClick={() => patchLayer(text.id, { uppercase: !text.uppercase })}>
                    AA
                  </Button>
                  {(["left", "center", "right"] as const).map((a) => (
                    <Button key={a} size="icon-xs" variant={text.align === a ? "default" : "outline"} aria-label={a} onClick={() => patchLayer(text.id, { align: a })}>
                      {a === "left" ? <AlignLeft /> : a === "center" ? <AlignCenter /> : <AlignRight />}
                    </Button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField label={t("studio.tpl.size")} value={text.fontSize} min={8} onChange={(v) => patchLayer(text.id, { fontSize: Math.max(8, v) })} />
                  <NumberField label={t("studio.tpl.angle")} value={text.angle} min={-360} max={360} onChange={(v) => patchLayer(text.id, { angle: v })} />
                  <NumberField label={t("studio.tpl.spacing")} value={text.charSpacing} step={10} onChange={(v) => patchLayer(text.id, { charSpacing: v })} />
                  <NumberField label={t("studio.tpl.lineHeight")} value={text.lineHeight} step={0.05} onChange={(v) => patchLayer(text.id, { lineHeight: v })} />
                </div>
                <label className="block space-y-1 text-xs">
                  <span className="text-muted-foreground">
                    {t("studio.tpl.curve")}: {text.curve}
                  </span>
                  <input type="range" min={-100} max={100} value={text.curve} onChange={(e) => patchLayer(text.id, { curve: Number(e.target.value) })} className="w-full" />
                </label>
                {text.curve !== 0 && <NumberField label={t("studio.tpl.curveWidth")} value={text.width} step={50} onChange={(v) => patchLayer(text.id, { width: Math.max(50, v) })} />}
                <VariantColorPicker label={t("studio.tpl.fill")} value={text.fill} active={variant} onChange={(fill) => patchLayer(text.id, { fill })} />
                <div className="space-y-1.5 rounded-lg border p-2">
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <Checkbox checked={!!text.stroke} onCheckedChange={(v) => patchLayer(text.id, { stroke: v === true ? { color: { ...DEFAULT_STROKE }, width: Math.round(data.width * 0.004) } : null })} /> {t("studio.tpl.stroke")}
                  </label>
                  {text.stroke && (
                    <>
                      <NumberField label={t("studio.tpl.strokeWidth")} value={text.stroke.width} onChange={(v) => patchLayer(text.id, { stroke: { ...text.stroke!, width: Math.max(0, v) } })} />
                      <VariantColorPicker label={t("studio.tpl.strokeColor")} value={text.stroke.color} active={variant} onChange={(color) => patchLayer(text.id, { stroke: { ...text.stroke!, color } })} />
                    </>
                  )}
                </div>
                <div className="space-y-1.5 rounded-lg border p-2">
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <Checkbox checked={!!text.shadow} onCheckedChange={(v) => patchLayer(text.id, { shadow: v === true ? { color: { ...DEFAULT_SHADOW }, blur: 20, offsetX: 12, offsetY: 12 } : null })} /> {t("studio.tpl.shadow")}
                  </label>
                  {text.shadow && (
                    <>
                      <div className="grid grid-cols-3 gap-1.5">
                        <NumberField label={t("studio.tpl.blur")} value={text.shadow.blur} onChange={(v) => patchLayer(text.id, { shadow: { ...text.shadow!, blur: Math.max(0, v) } })} />
                        <NumberField label="X" value={text.shadow.offsetX} onChange={(v) => patchLayer(text.id, { shadow: { ...text.shadow!, offsetX: v } })} />
                        <NumberField label="Y" value={text.shadow.offsetY} onChange={(v) => patchLayer(text.id, { shadow: { ...text.shadow!, offsetY: v } })} />
                      </div>
                      <VariantColorPicker label={t("studio.tpl.shadowColor")} value={text.shadow.color} active={variant} onChange={(color) => patchLayer(text.id, { shadow: { ...text.shadow!, color } })} />
                    </>
                  )}
                </div>
              </>
            )}
            {image && (
              <div className="grid grid-cols-2 gap-2">
                <NumberField label={t("studio.tpl.width")} value={image.width} step={50} onChange={(v) => patchLayer(image.id, { width: Math.max(10, v) })} />
                <NumberField label={t("studio.tpl.angle")} value={image.angle} onChange={(v) => patchLayer(image.id, { angle: v })} />
                <NumberField label={t("studio.tpl.opacity")} value={image.opacity} step={0.05} min={0} max={1} onChange={(v) => patchLayer(image.id, { opacity: Math.max(0, Math.min(1, v)) })} />
              </div>
            )}
            {!selected && <p className="text-xs text-muted-foreground">{t("studio.tpl.pickLayerHint")}</p>}
          </CardContent>
        </Card>
      </div>

      {/* Ciktilar */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(["samples", "order", "bulk", "etsy", "copy"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={cn("rounded-md px-3 py-1.5 text-sm font-medium", tab === k ? "bg-muted" : "text-muted-foreground hover:bg-muted/60")}>
                {t(`studio.tpl.tabs.${k}`)}
              </button>
            ))}
            <span className="ml-auto flex flex-wrap items-center gap-2 text-xs">
              {t("studio.tpl.outVariants")}
              {outChoices.map((v) => (
                <label key={v} className="flex items-center gap-1">
                  <Checkbox checked={outVariants.has(v)} onCheckedChange={(c) => setOutVariants((p) => { const n = new Set(p); if (c === true) n.add(v); else n.delete(v); return n; })} />
                  {t(`studio.variant.${v}`)}
                </label>
              ))}
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {busy && (
            <p className="flex items-center gap-2 text-sm">
              <Loader2 className="size-4 animate-spin" /> {busy}
            </p>
          )}

          {tab === "samples" && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">{t("studio.tpl.samplesHint")}</p>
              {data.samples.length > 0 && (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40">
                        {data.fields.map((f) => (
                          <th key={f.placeholder} className="px-2 py-1.5 text-left font-mono text-xs font-medium">
                            {f.placeholder}
                          </th>
                        ))}
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {data.samples.map((s, si) => (
                        <tr key={si} className="border-b last:border-0">
                          {data.fields.map((f) => (
                            <td key={f.placeholder} className="px-1 py-1">
                              <Input className="h-7" value={s[f.placeholder] ?? ""} maxLength={f.maxChars} onChange={(e) => update((d) => ({ ...d, samples: d.samples.map((x, k) => (k === si ? { ...x, [f.placeholder]: e.target.value } : x)) }))} />
                            </td>
                          ))}
                          <td className="px-1">
                            <Button size="icon-xs" variant="ghost" aria-label={t("ctlg.delete")} onClick={() => update((d) => ({ ...d, samples: d.samples.filter((_, k) => k !== si) }))}>
                              <Trash2 />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => update((d) => ({ ...d, samples: autoSamples(d.fields.map((f) => ({ ...f })), 4) as SpecSample[] }))}>
                  {t("studio.spec.autoSamples")}
                </Button>
                <Button size="sm" variant="outline" disabled={data.samples.length >= 20} onClick={() => update((d) => ({ ...d, samples: [...d.samples, { ...values }] }))}>
                  <Plus /> {t("studio.tpl.addCurrent")}
                </Button>
                <Button size="sm" disabled={!!busy || data.samples.length === 0 || variantsOut.length === 0} onClick={() => void runMany(sampleJobs(), `${baseName}-ornekler.zip`)}>
                  <Download /> {t("studio.tpl.downloadSamples", { count: data.samples.length * variantsOut.length })}
                </Button>
              </div>
              <div className="flex flex-wrap items-end gap-2 border-t pt-3">
                <div className="space-y-1">
                  <Label className="text-xs">{t("studio.clean.section")}</Label>
                  {sections.length === 0 ? (
                    <p className="text-xs text-muted-foreground">{t("studio.clean.noSections")}</p>
                  ) : (
                    <SingleSelect className="w-60" value={sectionId} onChange={setSectionId} options={sections.map((x) => ({ value: x.id, label: `${x.name} (${x.code})` }))} />
                  )}
                </div>
                <Button size="sm" disabled={!!busy || !sectionId || variantsOut.length === 0} onClick={() => void exportSection()} data-testid="template-export">
                  <FolderUp /> {t("studio.tpl.exportSection", { count: variantsOut.length })}
                </Button>
                <p className="w-full text-xs text-muted-foreground">{t("studio.tpl.exportHint")}</p>
              </div>
            </div>
          )}

          {tab === "order" && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">{t("studio.tpl.orderHint")}</p>
              <div className="flex flex-wrap items-end gap-2">
                {data.fields.map((f) => (
                  <label key={f.placeholder} className="space-y-1 text-xs">
                    <span>
                      {f.label} <span className="font-mono text-muted-foreground">({f.placeholder}, ≤{f.maxChars})</span>
                    </span>
                    <Input className={cn("h-8 w-44", fieldLong.includes(f.placeholder) && "border-amber-500")} value={orderValues[f.placeholder] ?? ""} onChange={(e) => setOrderValues((x) => ({ ...x, [f.placeholder]: e.target.value }))} />
                  </label>
                ))}
                <Button size="sm" variant="outline" onClick={() => setValues({ ...orderValues })}>
                  {t("studio.tpl.previewOrder")}
                </Button>
                <Button size="sm" disabled={!!busy || variantsOut.length === 0} onClick={() => void runMany(variantsOut.map((v) => ({ v, vals: orderValues, name: `${baseName}-${fileNameFor(orderValues, "siparis")}-${v}.png` })), `${baseName}-${fileNameFor(orderValues, "siparis")}.zip`)}>
                  <Download /> {t("studio.tpl.downloadOrder")}
                </Button>
              </div>
              {fieldLong.length > 0 && <p className="text-xs text-amber-700">{t("studio.tpl.tooLong", { fields: fieldLong.join(", ") })}</p>}
            </div>
          )}

          {tab === "bulk" && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">{t("studio.tpl.bulkHint", { fields: data.fields.map((f) => f.placeholder).join(", ") })}</p>
              <Textarea rows={6} value={bulkText} placeholder={"Emma, 2026\nLiam, 2025"} onChange={(e) => setBulkText(e.target.value)} className="font-mono text-sm" />
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm">{t("studio.tpl.bulkCount", { rows: orderRows.length, files: orderRows.length * variantsOut.length })}</span>
                <Button size="sm" disabled={!!busy || orderRows.length === 0 || variantsOut.length === 0} onClick={() => void runMany(orderRows.flatMap((row, i) => variantsOut.map((v) => ({ v, vals: row, name: `${String(i + 1).padStart(3, "0")}-${fileNameFor(row, "siparis")}-${v}.png` }))), `${baseName}-siparisler.zip`)}>
                  <Download /> {t("studio.tpl.downloadBulk")}
                </Button>
              </div>
            </div>
          )}

          {tab === "etsy" && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">{t("studio.spec.instructionsHint")}</p>
              <Textarea readOnly rows={5} value={template.instructions} className="font-mono text-sm" />
              <Button size="sm" variant="outline" onClick={() => void navigator.clipboard?.writeText(template.instructions).then(() => toast.success(t("studio.spec.copied")))}>
                <Copy /> {t("studio.spec.copy")}
              </Button>
            </div>
          )}

          {tab === "copy" && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">{t("studio.tpl.copyHint")}</p>
              <div className="flex flex-wrap items-end gap-2">
                <SingleSelect className="w-80" value={copyTarget} onChange={setCopyTarget} options={[{ value: "", label: t("studio.tpl.copySame") }, ...prompts.map((p) => ({ value: p.id, label: p.title }))]} />
                <Button size="sm" disabled={pending} onClick={copyTo}>
                  <Copy /> {t("studio.tpl.copyRun")}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

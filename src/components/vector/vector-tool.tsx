"use client";

import { Download, FileUp, Loader2, Save, Wand2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { listVectorSkusAction, prepareVectorUploadAction, type VectorSkuOption } from "@/app/(dashboard)/katalog/vektor/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useT } from "@/lib/i18n/client";
import { buildPremiumInput, downloadBlob, loadBitmap, startTrace, svgToPdf, svgToPng, toRawImage, type LoadedImage, type TraceHandle } from "@/lib/vector/browser";
import { VECTOR_MIME, vectorFileName, type VectorExt } from "@/lib/vector/filenames";
import {
  ACCEPTED_TYPES,
  DEFAULT_SETTINGS,
  DETAIL_PRESETS,
  MAX_COLORS,
  MAX_INPUT_BYTES,
  MIN_COLORS,
  traceSize,
  type VectorSettings,
} from "@/lib/vector/options";
import { parseSvgSize, svgStats, type SvgStats } from "@/lib/vector/svg";
import { putFile } from "@/lib/uploads/browser";

type Props = {
  sections: { id: string; name: string; code: string }[];
  premiumEnabled: boolean;
  driveConnected: boolean;
};

type Source = { blob: Blob; name: string; width: number; height: number; sku: { id: string; code: string } | null };
type Result = {
  svg: string;
  stats: SvgStats;
  engine: "free" | "premium";
  /** Ucretli motor deneme kipi (filigranli) */
  test: boolean;
  credits: string | null;
  background: { r: number; g: number; b: number } | null;
  trace: ReturnType<typeof traceSize> | null;
};
type Backdrop = "checker" | "white" | "black";

const CHECKER: React.CSSProperties = {
  backgroundColor: "#ffffff",
  backgroundImage: "linear-gradient(45deg,#d9d9d9 25%,transparent 25%,transparent 75%,#d9d9d9 75%),linear-gradient(45deg,#d9d9d9 25%,transparent 25%,transparent 75%,#d9d9d9 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,8px 8px",
};
const backdropStyle = (b: Backdrop): React.CSSProperties => (b === "checker" ? CHECKER : { backgroundColor: b === "white" ? "#ffffff" : "#000000" });

const fmtKb = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const hex = (c: { r: number; g: number; b: number }) => `#${[c.r, c.g, c.b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;

export function VectorTool({ sections, premiumEnabled, driveConnected }: Props) {
  const t = useT();
  const [source, setSource] = useState<Source | null>(null);
  const imageRef = useRef<LoadedImage | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const [sectionId, setSectionId] = useState("");
  const [skus, setSkus] = useState<VectorSkuOption[] | null>(null);
  const [skusLoading, setSkusLoading] = useState(false);
  const [skuId, setSkuId] = useState("");
  const [skuFileId, setSkuFileId] = useState("");
  const [skuFetching, setSkuFetching] = useState(false);

  const [settings, setSettings] = useState<VectorSettings>(DEFAULT_SETTINGS);
  const [engine, setEngine] = useState<"free" | "premium">("free");
  const [testMode, setTestMode] = useState(true);

  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState<"prepare" | "trace" | "finish" | "send">("prepare");
  const [elapsed, setElapsed] = useState(0);
  const [runError, setRunError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const handle = useRef<TraceHandle | null>(null);
  const abort = useRef<AbortController | null>(null);

  const [zoom, setZoom] = useState(100);
  const [backdrop, setBackdrop] = useState<Backdrop>("checker");
  const paneA = useRef<HTMLDivElement>(null);
  const paneB = useRef<HTMLDivElement>(null);
  const syncing = useRef(false);

  const [busy, setBusy] = useState<VectorExt | "save" | null>(null);

  // Kaynak onizleme adresi
  const sourceUrl = useMemo(() => (source ? URL.createObjectURL(source.blob) : null), [source]);
  useEffect(() => () => (sourceUrl ? URL.revokeObjectURL(sourceUrl) : undefined), [sourceUrl]);

  // Vektor onizleme adresi
  const svgUrl = useMemo(() => (result ? URL.createObjectURL(new Blob([result.svg], { type: "image/svg+xml" })) : null), [result]);
  useEffect(() => () => (svgUrl ? URL.revokeObjectURL(svgUrl) : undefined), [svgUrl]);

  // Gecen sure sayaci
  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(id);
  }, [running]);

  // Sayfadan ayrilirken calisan isi sonlandir
  useEffect(
    () => () => {
      handle.current?.cancel();
      abort.current?.abort();
    },
    [],
  );

  const acceptBlob = useCallback(
    async (blob: Blob, name: string, sku: Source["sku"]) => {
      setSourceError(null);
      if (!(ACCEPTED_TYPES as readonly string[]).includes(blob.type)) return setSourceError(t("vector.source.badType"));
      if (blob.size > MAX_INPUT_BYTES) return setSourceError(t("vector.source.tooBig"));
      try {
        const img = await loadBitmap(blob);
        imageRef.current?.bitmap.close();
        imageRef.current = img;
        setSource({ blob, name, width: img.width, height: img.height, sku });
        setResult(null);
        setRunError(null);
      } catch {
        setSourceError(t("vector.source.loadFailed"));
      }
    },
    [t],
  );

  const onFiles = (files: FileList | null) => {
    const f = files?.[0];
    if (f) void acceptBlob(f, f.name, null);
  };

  const onSectionChange = async (id: string) => {
    setSectionId(id);
    setSkus(null);
    setSkuId("");
    setSkuFileId("");
    if (!id) return;
    setSkusLoading(true);
    const res = await listVectorSkusAction(id);
    setSkusLoading(false);
    if (res.ok) setSkus(res.data);
    else toast.error(res.error);
  };

  const skuOption = skus?.find((s) => s.id === skuId) ?? null;

  const loadSkuFile = async () => {
    const file = skuOption?.files.find((f) => f.id === skuFileId);
    if (!skuOption || !file) return;
    setSkuFetching(true);
    try {
      const res = await fetch(`/api/drive/file/${encodeURIComponent(file.id)}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setSourceError(body?.error ?? t("vector.source.loadFailed"));
        return;
      }
      const blob = await res.blob();
      await acceptBlob(blob, file.fileName, { id: skuOption.id, code: skuOption.code });
    } catch {
      setSourceError(t("vector.source.loadFailed"));
    } finally {
      setSkuFetching(false);
    }
  };

  const run = async () => {
    const img = imageRef.current;
    if (!img || !source || running) return;
    setElapsed(0);
    setRunning(true);
    setRunError(null);
    setStage("prepare");
    try {
      if (engine === "premium") {
        setStage("send");
        const input = await buildPremiumInput(img, settings);
        const form = new FormData();
        form.set("image", input.blob, "image.png");
        form.set("mode", testMode ? "test" : "production");
        form.set("colors", String(settings.colors));
        const ctl = new AbortController();
        abort.current = ctl;
        const res = await fetch("/api/vector/vectorizer-ai", { method: "POST", body: form, signal: ctl.signal });
        const body = (await res.json().catch(() => null)) as { svg?: string; mode?: string; creditsCharged?: string | null; error?: string } | null;
        if (!res.ok || !body?.svg) throw new Error(body?.error ?? t("vector.run.failed"));
        if (!parseSvgSize(body.svg)) throw new Error(t("vector.run.failed"));
        setResult({ svg: body.svg, stats: svgStats(body.svg), engine: "premium", test: body.mode !== "production", credits: body.creditsCharged ?? null, background: input.info.background, trace: null });
      } else {
        const { raw, size } = toRawImage(img, settings);
        const h = startTrace(raw, settings, setStage);
        handle.current = h;
        const out = await h.promise;
        setStage("finish");
        setResult({ svg: out.svg, stats: svgStats(out.svg), engine: "free", test: false, credits: null, background: out.background, trace: size });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg === "cancelled" || (e instanceof DOMException && e.name === "AbortError")) setRunError(t("vector.run.cancelled"));
      else setRunError(msg || t("vector.run.failed"));
    } finally {
      handle.current = null;
      abort.current = null;
      setRunning(false);
    }
  };

  const cancel = () => {
    handle.current?.cancel();
    abort.current?.abort();
  };

  const suffix = result?.test ? "test" : undefined;
  const nameFor = (ext: VectorExt) => vectorFileName(source?.name ?? "tasarim", ext, suffix);

  const makeBlob = async (ext: VectorExt): Promise<Blob> => {
    if (!result) throw new Error(t("vector.output.failed"));
    if (ext === "svg") return new Blob([result.svg], { type: VECTOR_MIME.svg });
    return ext === "pdf" ? svgToPdf(result.svg) : svgToPng(result.svg);
  };

  const download = async (ext: VectorExt) => {
    setBusy(ext);
    try {
      downloadBlob(await makeBlob(ext), nameFor(ext));
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t("vector.output.failed"));
    } finally {
      setBusy(null);
    }
  };

  const saveToSku = async () => {
    if (!result || !source?.sku) return;
    setBusy("save");
    try {
      const exts: VectorExt[] = ["svg", "pdf", "png"];
      const blobs = await Promise.all(exts.map(makeBlob));
      const prepared = await prepareVectorUploadAction({
        skuId: source.sku.id,
        origin: window.location.origin,
        files: exts.map((ext, i) => ({ name: nameFor(ext), ext, size: blobs[i].size })),
      });
      if (!prepared.ok) throw new Error(prepared.error);
      for (let i = 0; i < exts.length; i++) {
        const slot = prepared.data.find((s) => s.ext === exts[i]);
        if (!slot) throw new Error(t("vector.output.saveFailed"));
        await putFile(slot.uploadUrl, blobs[i], VECTOR_MIME[exts[i]], () => undefined);
      }
      toast.success(t("vector.output.saved", { sku: source.sku.code, n: exts.length }));
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t("vector.output.saveFailed"));
    } finally {
      setBusy(null);
    }
  };

  const syncScroll = (from: "a" | "b") => {
    if (syncing.current) return;
    const a = from === "a" ? paneA.current : paneB.current;
    const b = from === "a" ? paneB.current : paneA.current;
    if (!a || !b) return;
    syncing.current = true;
    const fx = a.scrollWidth - a.clientWidth > 0 ? a.scrollLeft / (a.scrollWidth - a.clientWidth) : 0;
    const fy = a.scrollHeight - a.clientHeight > 0 ? a.scrollTop / (a.scrollHeight - a.clientHeight) : 0;
    b.scrollLeft = fx * (b.scrollWidth - b.clientWidth);
    b.scrollTop = fy * (b.scrollHeight - b.clientHeight);
    requestAnimationFrame(() => (syncing.current = false));
  };

  const set = <K extends keyof VectorSettings>(key: K, value: VectorSettings[K]) => setSettings((s) => ({ ...s, [key]: value }));
  const stageText = stage === "send" ? t("vector.run.stageSend") : stage === "trace" ? t("vector.run.stageTrace") : stage === "finish" ? t("vector.run.stageFinish") : t("vector.run.stagePrepare");
  const traceNow = source ? traceSize(source.width, source.height, settings.upscale) : null;
  const selectCls = "h-8 w-full rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50";

  return (
    <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{t("vector.source.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                onFiles(e.dataTransfer.files);
              }}
              className={`flex flex-col items-center gap-2 rounded-lg border border-dashed p-4 text-center text-sm ${dragOver ? "border-primary bg-primary/5" : "border-border"}`}
            >
              <FileUp className="size-5 text-muted-foreground" />
              <p>{t("vector.source.drop")}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                {t("vector.source.pick")}
              </Button>
              <p className="text-xs text-muted-foreground">{t("vector.source.hint")}</p>
              <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
            </div>

            <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-medium text-muted-foreground">{t("vector.source.orSku")}</p>
              <select className={selectCls} value={sectionId} onChange={(e) => void onSectionChange(e.target.value)} aria-label={t("vector.source.section")}>
                <option value="">{t("vector.source.sectionPlaceholder")}</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
              {skusLoading && <p className="text-xs text-muted-foreground">{t("vector.source.loadingSkus")}</p>}
              {skus && skus.length === 0 && <p className="text-xs text-muted-foreground">{t("vector.source.noSkus")}</p>}
              {skus && skus.length > 0 && (
                <>
                  <select
                    className={selectCls}
                    value={skuId}
                    onChange={(e) => {
                      setSkuId(e.target.value);
                      setSkuFileId("");
                    }}
                    aria-label={t("vector.source.sku")}
                  >
                    <option value="">{t("vector.source.skuPlaceholder")}</option>
                    {skus.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code}
                      </option>
                    ))}
                  </select>
                  {skuOption && (
                    <select className={selectCls} value={skuFileId} onChange={(e) => setSkuFileId(e.target.value)} aria-label={t("vector.source.file")}>
                      <option value="">{t("vector.source.filePlaceholder")}</option>
                      {skuOption.files.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label} — {f.fileName}
                        </option>
                      ))}
                    </select>
                  )}
                  <Button type="button" size="sm" variant="outline" disabled={!skuFileId || skuFetching} onClick={() => void loadSkuFile()}>
                    {skuFetching ? <Loader2 className="animate-spin" /> : null}
                    {skuFetching ? t("vector.source.loadingFile") : t("vector.source.loadSku")}
                  </Button>
                </>
              )}
            </div>
            {sourceError && <p className="text-sm text-destructive">{sourceError}</p>}
            {source && (
              <div className="flex items-start justify-between gap-2 rounded-lg bg-muted/50 p-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium">{t("vector.source.current", { name: source.name, w: source.width, h: source.height })}</p>
                  {source.sku && <p className="text-muted-foreground">{t("vector.source.fromSku", { sku: source.sku.code })}</p>}
                </div>
                <Button type="button" size="icon-xs" variant="ghost" aria-label={t("vector.source.clear")} onClick={() => { setSource(null); setResult(null); imageRef.current = null; }}>
                  <X />
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("vector.engine.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <label className="flex items-start gap-2">
              <input type="radio" name="engine" className="mt-1" checked={engine === "free"} onChange={() => setEngine("free")} />
              <span>
                <span className="font-medium">{t("vector.engine.free")}</span>
                <span className="block text-xs text-muted-foreground">{t("vector.engine.freeNote")}</span>
              </span>
            </label>
            <label className={`flex items-start gap-2 ${premiumEnabled ? "" : "opacity-60"}`}>
              <input type="radio" name="engine" className="mt-1" disabled={!premiumEnabled} checked={engine === "premium"} onChange={() => setEngine("premium")} />
              <span>
                <span className="font-medium">{t("vector.engine.premium")}</span>
                <span className="block text-xs text-muted-foreground">{premiumEnabled ? t("vector.engine.premiumNote") : t("vector.engine.premiumOff")}</span>
              </span>
            </label>
            {premiumEnabled && engine === "premium" && (
              <label className="flex items-start gap-2 pl-6">
                <input type="checkbox" className="mt-1" checked={testMode} onChange={(e) => setTestMode(e.target.checked)} />
                <span>
                  <span className="font-medium">{t("vector.engine.testMode")}</span>
                  <span className="block text-xs text-muted-foreground">{t("vector.engine.testModeNote")}</span>
                </span>
              </label>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("vector.settings.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className={settings.singleColor ? "opacity-50" : ""}>
              <label className="mb-1 block text-xs font-medium" htmlFor="vec-colors">
                {t("vector.settings.colors", { n: settings.colors })}
              </label>
              <input id="vec-colors" type="range" min={MIN_COLORS} max={MAX_COLORS} value={settings.colors} disabled={settings.singleColor} onChange={(e) => set("colors", Number(e.target.value))} className="w-full" />
            </div>
            {engine === "free" && (
              <div>
                <p className="mb-1 text-xs font-medium">{t("vector.settings.preset")}</p>
                <div className="flex gap-1">
                  {DETAIL_PRESETS.map((p) => (
                    <Button key={p} type="button" size="sm" variant={settings.preset === p ? "default" : "outline"} onClick={() => set("preset", p)}>
                      {t(`vector.settings.presets.${p}`)}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={settings.removeBackground} onChange={(e) => set("removeBackground", e.target.checked)} />
              <span>
                <span className="font-medium">{t("vector.settings.removeBg")}</span>
                <span className="block text-xs text-muted-foreground">{t("vector.settings.removeBgNote")}</span>
              </span>
            </label>
            {engine === "free" && (
              <>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={settings.singleColor} onChange={(e) => set("singleColor", e.target.checked)} />
                  <span>
                    <span className="font-medium">{t("vector.settings.singleColor")}</span>
                    <span className="block text-xs text-muted-foreground">{t("vector.settings.singleColorNote")}</span>
                  </span>
                </label>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={settings.upscale} onChange={(e) => set("upscale", e.target.checked)} />
                  <span>
                    <span className="font-medium">{t("vector.settings.upscale")}</span>
                    <span className="block text-xs text-muted-foreground">{t("vector.settings.upscaleNote")}</span>
                  </span>
                </label>
              </>
            )}
            {engine === "free" && traceNow?.downscaled && source && (
              <p className="rounded-lg bg-amber-500/10 p-2 text-xs">{t("vector.settings.downscaleNote", { w: source.width, h: source.height, tw: traceNow.width, th: traceNow.height })}</p>
            )}
            <p className="text-xs text-muted-foreground">{t("vector.localNote")}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" disabled={!source || running} onClick={() => void run()}>
                {running ? <Loader2 className="animate-spin" /> : <Wand2 />}
                {result ? t("vector.run.again") : t("vector.run.start")}
              </Button>
              {running && (
                <Button type="button" variant="outline" onClick={cancel}>
                  {t("vector.run.cancel")}
                </Button>
              )}
            </div>
            {running && (
              <div className="space-y-1" role="status">
                <div className="h-1.5 w-full overflow-hidden rounded bg-muted">
                  <div className="h-full w-1/3 animate-pulse rounded bg-primary" />
                </div>
                <p className="text-xs text-muted-foreground">
                  {stageText} · {t("vector.run.elapsed", { s: elapsed })}
                </p>
              </div>
            )}
            {runError && <p className="text-sm text-destructive">{runError}</p>}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{t("vector.preview.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-2">
                <span className="w-32">{t("vector.preview.zoom", { n: zoom })}</span>
                <input type="range" min={100} max={400} step={25} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label={t("vector.preview.zoom", { n: zoom })} />
              </label>
              <div className="flex gap-1">
                {(["checker", "white", "black"] as const).map((b) => (
                  <Button key={b} type="button" size="xs" variant={backdrop === b ? "default" : "outline"} onClick={() => setBackdrop(b)}>
                    {t(b === "checker" ? "vector.preview.bgChecker" : b === "white" ? "vector.preview.bgWhite" : "vector.preview.bgBlack")}
                  </Button>
                ))}
              </div>
              <span className="text-muted-foreground">{t("vector.preview.bgNote")}</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {(
                [
                  { key: "a", label: t("vector.preview.original"), url: sourceUrl, ref: paneA },
                  { key: "b", label: t("vector.preview.vector"), url: svgUrl, ref: paneB },
                ] as const
              ).map((p) => (
                <div key={p.key} className="space-y-1">
                  <p className="text-xs font-medium">{p.label}</p>
                  <div ref={p.ref} onScroll={() => syncScroll(p.key)} className="max-h-[32rem] min-h-40 overflow-auto rounded-lg border"
                    // Kutu gorselin oranini alir (uzun gorsellerde 32rem ile sinirli; fazlasi kaydirilir)
                    style={{ ...backdropStyle(backdrop), aspectRatio: source ? `${source.width} / ${source.height}` : "1 / 1" }}
                  >
                    {p.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.url} alt={p.label} style={{ width: `${zoom}%`, maxWidth: "none", height: "auto", display: "block" }} />
                    ) : (
                      <p className="p-4 text-sm text-muted-foreground">{p.key === "b" ? t("vector.preview.empty") : ""}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {result && (
              <div className="space-y-1 text-xs text-muted-foreground">
                <p>{t("vector.preview.stats", { paths: result.stats.paths, colors: result.stats.colors, size: fmtKb(result.stats.bytes) })}</p>
                {result.engine === "free" && (
                  <p>{result.background ? t("vector.settings.bgFound", { color: hex(result.background) }) : settings.removeBackground ? t("vector.settings.bgNone") : ""}</p>
                )}
                {result.trace?.downscaled && source && <p>{t("vector.settings.downscaleNote", { w: source.width, h: source.height, tw: result.trace.width, th: result.trace.height })}</p>}
                {result.trace?.upscaled && <p>{t("vector.settings.upscaledNote", { tw: result.trace.width, th: result.trace.height })}</p>}
                {result.test && <p className="text-amber-600 dark:text-amber-400">{t("vector.preview.testWatermark")}</p>}
                {result.credits && <p>{t("vector.preview.credits", { n: result.credits })}</p>}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("vector.output.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {(["svg", "pdf", "png"] as const).map((ext) => (
                <Button key={ext} type="button" variant="outline" disabled={!result || busy !== null} onClick={() => void download(ext)}>
                  {busy === ext ? <Loader2 className="animate-spin" /> : <Download />}
                  {busy === ext ? t("vector.output.working") : t(`vector.output.${ext}`)}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{t("vector.output.pngNote")}</p>
            <div className="space-y-1 border-t pt-3">
              <Button type="button" disabled={!result || !source?.sku || result.test || busy !== null || !driveConnected} onClick={() => void saveToSku()}>
                {busy === "save" ? <Loader2 className="animate-spin" /> : <Save />}
                {busy === "save" ? t("vector.output.saving") : t("vector.output.saveToSku")}
              </Button>
              <p className="text-xs text-muted-foreground">{t("vector.output.saveHint")}</p>
              {result && !source?.sku && <p className="text-xs text-muted-foreground">{t("vector.output.noSku")}</p>}
              {result?.test && <p className="text-xs text-muted-foreground">{t("vector.output.noTestSave")}</p>}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

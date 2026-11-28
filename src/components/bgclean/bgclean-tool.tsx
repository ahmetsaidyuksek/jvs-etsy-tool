"use client";

import { Download, FileUp, Loader2, Pipette, Save, Trash2, Wand2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { listBgSkusAction, prepareCleanUploadAction, type BgSkuOption } from "@/app/(dashboard)/katalog/arka-plan/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { decodeImage, downloadBlob, encodePng, hasWebGpu, runClean, runSegment, stopSegment, zipBlobs, type CleanHandle, type SegmentProgress } from "@/lib/bgclean/browser";
import { defaultHoleMax, defaultSpeckMin } from "@/lib/bgclean/cleanup";
import { ACCEPTED_TYPES, CLEAN_MIME, MAX_INPUT_BYTES, MAX_SIDE, cleanFileName, uniqueNames } from "@/lib/bgclean/filenames";
import { resolveMode, type AiMask } from "@/lib/bgclean/pipeline";
import { DEFAULT_SETTINGS, type CleanSettings, type CleanStats, type Detection, type Mode, type Rgb, type RgbaImage } from "@/lib/bgclean/types";
import { useT } from "@/lib/i18n/client";
import { putFile } from "@/lib/uploads/browser";

type Props = {
  sections: { id: string; name: string; code: string }[];
  driveConnected: boolean;
};

type Status = "idle" | "processing" | "done" | "error" | "needsAi";
type Item = {
  id: string;
  name: string;
  blob: Blob;
  width: number;
  height: number;
  sku: { id: string; code: string } | null;
  status: Status;
  error?: string;
  detection?: Detection;
  stats?: CleanStats;
  outBlob?: Blob;
  outUrl?: string;
  speck?: { buffer: ArrayBuffer; width: number; height: number } | null;
  hasMask?: boolean;
};
type Backdrop = "checker" | "white" | "black" | "shirt";

const CHECKER: React.CSSProperties = {
  backgroundColor: "#ffffff",
  backgroundImage: "linear-gradient(45deg,#d9d9d9 25%,transparent 25%,transparent 75%,#d9d9d9 75%),linear-gradient(45deg,#d9d9d9 25%,transparent 25%,transparent 75%,#d9d9d9 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,8px 8px",
};
const backdropStyle = (b: Backdrop, shirt: string): React.CSSProperties => (b === "checker" ? CHECKER : { backgroundColor: b === "white" ? "#ffffff" : b === "black" ? "#000000" : shirt });
const hex = (c: Rgb) => `#${[c.r, c.g, c.b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
const mb = (n: number) => (n / 1024 / 1024).toFixed(0);
let seq = 0;
const newId = () => `i${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Onizleme tuvali: leke maskesini kirmizi piksellere cevirir. */
function SpeckOverlay({ speck }: { speck: { buffer: ArrayBuffer; width: number; height: number } }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const m = new Uint8Array(speck.buffer);
    const d = ctx.createImageData(speck.width, speck.height);
    for (let i = 0; i < m.length; i++) {
      if (m[i]) {
        d.data[i * 4] = 255;
        d.data[i * 4 + 3] = 230;
      }
    }
    ctx.putImageData(d, 0, 0);
  }, [speck]);
  return <canvas ref={ref} width={speck.width} height={speck.height} className="pointer-events-none absolute inset-0 size-full" style={{ imageRendering: "pixelated" }} />;
}

export function BgCleanTool({ sections, driveConnected }: Props) {
  const t = useT();
  const [items, setItems] = useState<Item[]>([]);
  const itemsRef = useRef<Item[]>([]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settings, setSettings] = useState<CleanSettings>(DEFAULT_SETTINGS);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const [sectionId, setSectionId] = useState("");
  const [skus, setSkus] = useState<BgSkuOption[] | null>(null);
  const [skusLoading, setSkusLoading] = useState(false);
  const [skuId, setSkuId] = useState("");
  const [skuFileId, setSkuFileId] = useState("");
  const [skuFetching, setSkuFetching] = useState(false);

  const decoded = useRef<{ id: string; img: RgbaImage } | null>(null);
  const masks = useRef(new Map<string, AiMask>());
  const tokens = useRef(new Map<string, number>());
  const handles = useRef(new Map<string, CleanHandle>());
  const [ai, setAi] = useState<{ busy: boolean; text: string }>({ busy: false, text: "" });
  const [queueBusy, setQueueBusy] = useState<{ done: number; total: number } | null>(null);
  const [picking, setPicking] = useState(false);

  const [zoom, setZoom] = useState(100);
  const [backdrop, setBackdrop] = useState<Backdrop>("checker");
  const [shirt, setShirt] = useState("#1f2a44");
  const [overlay, setOverlay] = useState(false);
  const paneA = useRef<HTMLDivElement>(null);
  const paneB = useRef<HTMLDivElement>(null);
  const syncing = useRef(false);
  const [paneSize, setPaneSize] = useState({ w: 480, h: 480 });
  const [busy, setBusy] = useState<"zip" | "save" | null>(null);
  const gpu = useMemo(() => (typeof navigator === "undefined" ? false : hasWebGpu()), []);

  const selected = items.find((i) => i.id === selectedId) ?? null;
  const patch = useCallback((id: string, p: Partial<Item>) => {
    setItems((prev) =>
      prev.map((i) => {
        if (i.id !== id) return i;
        if (p.outUrl !== undefined && i.outUrl && i.outUrl !== p.outUrl) URL.revokeObjectURL(i.outUrl);
        return { ...i, ...p };
      }),
    );
  }, []);

  const beforeUrl = useMemo(() => (selected ? URL.createObjectURL(selected.blob) : null), [selected?.id, selected?.blob]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => (beforeUrl ? URL.revokeObjectURL(beforeUrl) : undefined), [beforeUrl]);
  useEffect(
    () => () => {
      itemsRef.current.forEach((i) => i.outUrl && URL.revokeObjectURL(i.outUrl));
      handles.current.forEach((h) => h.cancel());
      stopSegment();
    },
    [],
  );

  // Onizleme alani olcusu (zoom 100% = sigdir)
  useEffect(() => {
    const el = paneA.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPaneSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setPaneSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [selectedId]);

  const getDecoded = useCallback(async (id: string): Promise<RgbaImage> => {
    if (decoded.current?.id === id) return decoded.current.img;
    const it = itemsRef.current.find((i) => i.id === id);
    if (!it) throw new Error("not-found");
    return decodeImage(it.blob);
  }, []);

  const aiProgress = useCallback(
    (p: SegmentProgress) => {
      if (p.phase === "download") setAi({ busy: true, text: t("bgclean.ai.downloading", { loaded: mb(p.loaded ?? 0), total: mb(p.total ?? 0) }) });
      else if (p.phase === "load") setAi({ busy: true, text: t("bgclean.ai.loading", { device: p.device ?? "" }) });
      else setAi({ busy: true, text: t("bgclean.ai.inferring", { device: p.device ?? "" }) });
    },
    [t],
  );

  /** Tek gorseli isler. allowAi: gerekirse yapay zeka maskesi uretir (model indirir). */
  const processItem = useCallback(
    async (id: string, cfg: CleanSettings, allowAi: boolean): Promise<void> => {
      const item = itemsRef.current.find((i) => i.id === id);
      if (!item) return;
      const token = (tokens.current.get(id) ?? 0) + 1;
      tokens.current.set(id, token);
      handles.current.get(id)?.cancel();
      patch(id, { status: "processing", error: undefined });
      try {
        const img = await getDecoded(id);
        let mask = masks.current.get(id) ?? null;
        const run = async (): Promise<Awaited<CleanHandle["promise"]>> => {
          const h = runClean(img, cfg, mask);
          handles.current.set(id, h);
          return h.promise;
        };
        let out = await run();
        if (out === "needs-mask") {
          if (!allowAi) {
            if (tokens.current.get(id) === token) patch(id, { status: "needsAi" });
            return;
          }
          setAi({ busy: true, text: t("bgclean.ai.running") });
          try {
            mask = await runSegment(img, aiProgress);
          } finally {
            setAi({ busy: false, text: "" });
          }
          masks.current.set(id, mask);
          patch(id, { hasMask: true });
          out = await run();
          if (out === "needs-mask") throw new Error(t("bgclean.run.failed"));
        }
        if (tokens.current.get(id) !== token) return;
        const png = await encodePng({ width: out.width, height: out.height, data: new Uint8ClampedArray(out.buffer) });
        if (tokens.current.get(id) !== token) return;
        patch(id, { status: "done", detection: out.detection, stats: out.stats, outBlob: png, outUrl: URL.createObjectURL(png), speck: out.speck });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        if (msg === "cancelled") return;
        if (tokens.current.get(id) === token) patch(id, { status: "error", error: msg || t("bgclean.run.failed") });
      } finally {
        handles.current.delete(id);
      }
    },
    [aiProgress, getDecoded, patch, t],
  );

  // Secili gorsel: coz, algila
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    void (async () => {
      const it = itemsRef.current.find((i) => i.id === selectedId);
      if (!it) return;
      try {
        const img = await decodeImage(it.blob);
        if (cancelled) return;
        decoded.current = { id: selectedId, img };
        const { detectBackground } = await import("@/lib/bgclean/detect");
        patch(selectedId, { detection: detectBackground(img.data, img.width, img.height) });
      } catch {
        if (!cancelled) patch(selectedId, { status: "error", error: t("bgclean.source.loadFailed") });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId, patch, t]);

  // Ayar/secim degisince secili gorseli otomatik yeniden isle (yapay zeka indirmesi otomatik baslamaz)
  useEffect(() => {
    if (!selectedId) return;
    const id = setTimeout(async () => {
      const it = itemsRef.current.find((i) => i.id === selectedId);
      if (!it || it.status === "error" && it.error === t("bgclean.source.loadFailed")) return;
      // algilama henuz yoksa once coz
      await getDecoded(selectedId).catch(() => null);
      const cur = itemsRef.current.find((i) => i.id === selectedId);
      const det = cur?.detection;
      if (det && resolveMode(settings, det) === "complex" && !masks.current.has(selectedId)) {
        patch(selectedId, { status: "needsAi" });
        return;
      }
      void processItem(selectedId, settings, false);
    }, 350);
    return () => clearTimeout(id);
  }, [selectedId, settings, processItem, getDecoded, patch, t, selected?.detection?.kind]);

  const addFiles = useCallback(
    async (files: { blob: Blob; name: string; sku: Item["sku"] }[]) => {
      setSourceError(null);
      const added: Item[] = [];
      const errors: string[] = [];
      for (const f of files) {
        if (!(ACCEPTED_TYPES as readonly string[]).includes(f.blob.type)) {
          errors.push(t("bgclean.source.badType", { name: f.name }));
          continue;
        }
        if (f.blob.size > MAX_INPUT_BYTES) {
          errors.push(t("bgclean.source.tooBig", { name: f.name }));
          continue;
        }
        try {
          const bmp = await createImageBitmap(f.blob);
          const { width, height } = bmp;
          bmp.close();
          if (Math.max(width, height) > MAX_SIDE) {
            errors.push(t("bgclean.source.tooLarge", { name: f.name }));
            continue;
          }
          added.push({ id: newId(), name: f.name, blob: f.blob, width, height, sku: f.sku, status: "idle" });
        } catch {
          errors.push(`${f.name}: ${t("bgclean.source.loadFailed")}`);
        }
      }
      if (errors.length) setSourceError(errors.join(" "));
      if (added.length) {
        setItems((prev) => [...prev, ...added]);
        setSelectedId((cur) => cur ?? added[0].id);
      }
    },
    [t],
  );

  const onFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    void addFiles(Array.from(list).map((f) => ({ blob: f, name: f.name, sku: null })));
  };

  const removeItem = (id: string) => {
    handles.current.get(id)?.cancel();
    masks.current.delete(id);
    const it = itemsRef.current.find((i) => i.id === id);
    if (it?.outUrl) URL.revokeObjectURL(it.outUrl);
    if (decoded.current?.id === id) decoded.current = null;
    setItems((prev) => prev.filter((i) => i.id !== id));
    setSelectedId((cur) => (cur === id ? (itemsRef.current.find((i) => i.id !== id)?.id ?? null) : cur));
  };

  const clearAll = () => {
    handles.current.forEach((h) => h.cancel());
    itemsRef.current.forEach((i) => i.outUrl && URL.revokeObjectURL(i.outUrl));
    masks.current.clear();
    decoded.current = null;
    setItems([]);
    setSelectedId(null);
  };

  const onSectionChange = async (id: string) => {
    setSectionId(id);
    setSkus(null);
    setSkuId("");
    setSkuFileId("");
    if (!id) return;
    setSkusLoading(true);
    const res = await listBgSkusAction(id);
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
        setSourceError(body?.error ?? t("bgclean.source.loadFailed"));
        return;
      }
      const blob = await res.blob();
      await addFiles([{ blob, name: file.fileName, sku: { id: skuOption.id, code: skuOption.code } }]);
    } catch {
      setSourceError(t("bgclean.source.loadFailed"));
    } finally {
      setSkuFetching(false);
    }
  };

  const processAll = async () => {
    const ids = itemsRef.current.map((i) => i.id);
    setQueueBusy({ done: 0, total: ids.length });
    for (let k = 0; k < ids.length; k++) {
      await processItem(ids[k], settings, true);
      setQueueBusy({ done: k + 1, total: ids.length });
    }
    setQueueBusy(null);
  };

  const runAiForSelected = async () => {
    if (!selectedId) return;
    await processItem(selectedId, settings, true);
  };

  const downloadOne = (it: Item) => {
    if (it.outBlob) downloadBlob(it.outBlob, cleanFileName(it.name));
  };
  const downloadZip = async () => {
    const done = itemsRef.current.filter((i) => i.outBlob);
    if (done.length === 0) return toast.info(t("bgclean.queue.noneDone"));
    setBusy("zip");
    try {
      const names = uniqueNames(done.map((i) => cleanFileName(i.name)));
      downloadBlob(await zipBlobs(done.map((i, k) => ({ name: names[k], blob: i.outBlob as Blob }))), "temiz_tasarimlar.zip");
    } catch {
      toast.error(t("bgclean.output.failed"));
    } finally {
      setBusy(null);
    }
  };

  const saveToSku = async () => {
    if (!selected?.outBlob || !selected.sku) return;
    setBusy("save");
    try {
      const name = cleanFileName(selected.name);
      const prepared = await prepareCleanUploadAction({ skuId: selected.sku.id, origin: window.location.origin, files: [{ name, size: selected.outBlob.size }] });
      if (!prepared.ok) throw new Error(prepared.error);
      await putFile(prepared.data[0].uploadUrl, selected.outBlob, CLEAN_MIME, () => undefined);
      toast.success(t("bgclean.output.saved", { sku: selected.sku.code }));
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t("bgclean.output.saveFailed"));
    } finally {
      setBusy(null);
    }
  };

  const onPickColor = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!picking || !selected || decoded.current?.id !== selected.id) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const img = decoded.current.img;
    const x = Math.min(img.width - 1, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * img.width)));
    const y = Math.min(img.height - 1, Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * img.height)));
    const o = (y * img.width + x) * 4;
    setSettings((s) => ({ ...s, keyColor: { r: img.data[o], g: img.data[o + 1], b: img.data[o + 2] }, mode: "solid" }));
    setPicking(false);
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

  const set = <K extends keyof CleanSettings>(key: K, value: CleanSettings[K]) => setSettings((s) => ({ ...s, [key]: value }));
  const selectCls = "h-8 w-full rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50";
  const detection = selected?.detection;
  const resolved = detection ? resolveMode(settings, detection) : null;
  const kindText = detection
    ? detection.kind === "transparent"
      ? t("bgclean.mode.kindTransparent")
      : detection.kind === "solid"
        ? t("bgclean.mode.kindSolid", { color: detection.color ? hex(detection.color) : "" })
        : t("bgclean.mode.kindComplex")
    : "";
  const keyShown = settings.keyColor ?? detection?.color ?? null;
  const speckAuto = settings.speckMinPx === null;
  const dims = selected ? { w: selected.width, h: selected.height } : { w: 1, h: 1 };
  const fit = Math.max(40, Math.min(paneSize.w - 16, (paneSize.h - 16) * (dims.w / dims.h)));
  const stageW = (fit * zoom) / 100;
  const stats = selected?.stats;
  const modeLabel = (m: string) => (m === "solid" ? t("bgclean.stats.modeSolid") : m === "complex" ? t("bgclean.stats.modeComplex") : t("bgclean.stats.modeCleanOnly"));

  const stage = (side: "before" | "after") => (
    <div
      className="relative mx-auto"
      style={{ width: stageW, aspectRatio: `${dims.w}/${dims.h}`, ...backdropStyle(backdrop, shirt), cursor: side === "before" && picking ? "crosshair" : undefined }}
      onClick={side === "before" ? onPickColor : undefined}
    >
      {side === "before" && beforeUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={beforeUrl} alt="" className="absolute inset-0 size-full select-none" draggable={false} />
      )}
      {side === "before" && overlay && selected?.speck && <SpeckOverlay speck={selected.speck} />}
      {side === "after" && selected?.outUrl && stats && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={selected.outUrl}
          alt=""
          draggable={false}
          className="absolute select-none outline outline-1 outline-dashed outline-sky-500/70"
          style={{ left: `${(stats.bbox.x / dims.w) * 100}%`, top: `${(stats.bbox.y / dims.h) * 100}%`, width: `${(stats.width / dims.w) * 100}%`, height: `${(stats.height / dims.h) * 100}%` }}
        />
      )}
    </div>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-[24rem_1fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{t("bgclean.source.title")}</CardTitle>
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
              <p>{t("bgclean.source.drop")}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                {t("bgclean.source.pick")}
              </Button>
              <p className="text-xs text-muted-foreground">{t("bgclean.source.hint")}</p>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  onFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>

            <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-medium text-muted-foreground">{t("bgclean.source.orSku")}</p>
              <select className={selectCls} value={sectionId} onChange={(e) => void onSectionChange(e.target.value)} aria-label={t("bgclean.source.section")}>
                <option value="">{t("bgclean.source.sectionPlaceholder")}</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
              {skusLoading && <p className="text-xs text-muted-foreground">{t("bgclean.source.loadingSkus")}</p>}
              {skus && skus.length === 0 && <p className="text-xs text-muted-foreground">{t("bgclean.source.noSkus")}</p>}
              {skus && skus.length > 0 && (
                <>
                  <select
                    className={selectCls}
                    value={skuId}
                    onChange={(e) => {
                      setSkuId(e.target.value);
                      setSkuFileId("");
                    }}
                    aria-label={t("bgclean.source.sku")}
                  >
                    <option value="">{t("bgclean.source.skuPlaceholder")}</option>
                    {skus.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code}
                      </option>
                    ))}
                  </select>
                  {skuOption && (
                    <select className={selectCls} value={skuFileId} onChange={(e) => setSkuFileId(e.target.value)} aria-label={t("bgclean.source.file")}>
                      <option value="">{t("bgclean.source.filePlaceholder")}</option>
                      {skuOption.files.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label} — {f.fileName}
                        </option>
                      ))}
                    </select>
                  )}
                  <Button type="button" size="sm" variant="outline" disabled={!skuFileId || skuFetching} onClick={() => void loadSkuFile()}>
                    {skuFetching ? <Loader2 className="animate-spin" /> : null}
                    {skuFetching ? t("bgclean.source.loadingFile") : t("bgclean.source.loadSku")}
                  </Button>
                </>
              )}
            </div>
            {sourceError && <p className="text-sm text-destructive">{sourceError}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("bgclean.queue.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {items.length === 0 && <p className="text-xs text-muted-foreground">{t("bgclean.queue.empty")}</p>}
            <ul className="max-h-64 space-y-1 overflow-auto">
              {items.map((i) => (
                <li key={i.id} className={`flex items-center gap-2 rounded-lg border px-2 py-1 ${i.id === selectedId ? "border-primary bg-primary/5" : "border-border"}`}>
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setSelectedId(i.id)}>
                    <span className="block truncate text-xs font-medium">{i.name}</span>
                    <span className={`block text-[11px] ${i.status === "error" ? "text-destructive" : "text-muted-foreground"}`}>
                      {i.status === "processing" && <Loader2 className="mr-1 inline size-3 animate-spin" />}
                      {t(`bgclean.queue.status.${i.status}`)}
                      {i.stats ? ` · ${i.stats.width}×${i.stats.height}` : ""}
                      {i.error && i.status === "error" ? ` · ${i.error}` : ""}
                    </span>
                  </button>
                  <Button type="button" size="icon-xs" variant="ghost" disabled={!i.outBlob} aria-label={t("bgclean.output.download")} onClick={() => downloadOne(i)}>
                    <Download />
                  </Button>
                  <Button type="button" size="icon-xs" variant="ghost" aria-label={t("bgclean.queue.remove")} onClick={() => removeItem(i.id)}>
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
            {items.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="button" size="sm" disabled={queueBusy !== null || ai.busy} onClick={() => void processAll()}>
                  {queueBusy ? <Loader2 className="animate-spin" /> : <Wand2 />}
                  {queueBusy ? t("bgclean.queue.processing", { done: queueBusy.done, total: queueBusy.total }) : t("bgclean.queue.processAll")}
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={busy === "zip" || !items.some((i) => i.outBlob)} onClick={() => void downloadZip()}>
                  {busy === "zip" ? <Loader2 className="animate-spin" /> : <Download />}
                  {busy === "zip" ? t("bgclean.queue.zipping") : t("bgclean.queue.downloadAll")}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={clearAll}>
                  <Trash2 />
                  {t("bgclean.queue.clear")}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("bgclean.mode.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <select className={selectCls} value={settings.mode} onChange={(e) => set("mode", e.target.value as Mode)} aria-label={t("bgclean.mode.title")}>
              <option value="auto">{t("bgclean.mode.auto")}</option>
              <option value="solid">{t("bgclean.mode.solid")}</option>
              <option value="complex">{t("bgclean.mode.complex")}</option>
              <option value="cleanOnly">{t("bgclean.mode.cleanOnly")}</option>
            </select>
            {detection && <p className="text-xs font-medium">{t("bgclean.mode.detected", { kind: kindText })}</p>}
            <p className="text-xs text-muted-foreground">{t("bgclean.mode.modeNote")}</p>

            {resolved === "solid" && (
              <div className="space-y-3 border-t pt-3">
                <p className="text-xs font-semibold">{t("bgclean.key.title")}</p>
                <div className="flex items-center gap-2">
                  <span className="text-xs">{t("bgclean.key.color")}:</span>
                  <span className="inline-block size-5 rounded border" style={{ backgroundColor: keyShown ? hex(keyShown) : "transparent" }} />
                  <span className="text-xs tabular-nums">{keyShown ? hex(keyShown) : "—"}</span>
                  {!settings.keyColor && <span className="text-xs text-muted-foreground">({t("bgclean.key.auto")})</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant={picking ? "default" : "outline"} onClick={() => setPicking((p) => !p)}>
                    <Pipette />
                    {t("bgclean.key.pick")}
                  </Button>
                  {settings.keyColor && (
                    <Button type="button" size="sm" variant="ghost" onClick={() => set("keyColor", null)}>
                      {t("bgclean.key.reset")}
                    </Button>
                  )}
                </div>
                {picking && <p className="text-xs text-primary">{t("bgclean.key.picking")}</p>}
                <div>
                  <label className="mb-1 block text-xs font-medium" htmlFor="bg-tol">
                    {t("bgclean.key.tolerance", { n: settings.tolerance })}
                  </label>
                  <input id="bg-tol" type="range" min={1} max={60} value={settings.tolerance} onChange={(e) => set("tolerance", Number(e.target.value))} className="w-full" />
                  <p className="text-[11px] text-muted-foreground">{t("bgclean.key.toleranceNote")}</p>
                </div>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={settings.removeEnclosed} onChange={(e) => set("removeEnclosed", e.target.checked)} />
                  <span>
                    <span className="font-medium">{t("bgclean.key.enclosed")}</span>
                    <span className="block text-xs text-muted-foreground">{t("bgclean.key.enclosedNote")}</span>
                  </span>
                </label>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={settings.decontaminate} onChange={(e) => set("decontaminate", e.target.checked)} />
                  <span>
                    <span className="font-medium">{t("bgclean.key.decontaminate")}</span>
                    <span className="block text-xs text-muted-foreground">{t("bgclean.key.decontaminateNote")}</span>
                  </span>
                </label>
              </div>
            )}

            {(resolved === "complex" || settings.mode === "complex") && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-semibold">{t("bgclean.ai.title")}</p>
                <p className="text-xs font-medium text-primary">{t("bgclean.ai.label")}</p>
                <p className="text-xs text-muted-foreground">{t("bgclean.ai.model")}</p>
                <p className="text-xs text-muted-foreground">{gpu ? t("bgclean.ai.sizeGpu") : t("bgclean.ai.sizeWasm")}</p>
                <Button type="button" size="sm" disabled={!selected || ai.busy} onClick={() => void runAiForSelected()}>
                  {ai.busy ? <Loader2 className="animate-spin" /> : <Wand2 />}
                  {ai.busy ? ai.text || t("bgclean.ai.running") : selected?.hasMask ? t("bgclean.ai.ready") : t("bgclean.ai.run")}
                </Button>
                {settings.mode === "auto" && selected?.status === "needsAi" && <p className="text-xs text-muted-foreground">{t("bgclean.mode.autoComplex")}</p>}
                <p className="text-[11px] text-muted-foreground">{t("bgclean.ai.note")}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("bgclean.cleanup.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <label className="mb-1 block text-xs font-medium" htmlFor="bg-noise">
                {t("bgclean.cleanup.noise", { n: settings.noiseAlpha })}
              </label>
              <input id="bg-noise" type="range" min={1} max={64} value={settings.noiseAlpha} onChange={(e) => set("noiseAlpha", Number(e.target.value))} className="w-full" />
            </div>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={settings.despeckle} onChange={(e) => set("despeckle", e.target.checked)} />
              <span className="font-medium">{t("bgclean.cleanup.despeckle")}</span>
            </label>
            {settings.despeckle && (
              <div className="space-y-1 pl-6">
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={speckAuto} onChange={(e) => set("speckMinPx", e.target.checked ? null : selected ? defaultSpeckMin(selected.width, selected.height) : 100)} />
                  {t("bgclean.cleanup.speckAuto")}
                </label>
                <label className="block text-xs font-medium" htmlFor="bg-speck">
                  {t("bgclean.cleanup.speckMin", { n: settings.speckMinPx ?? (selected ? defaultSpeckMin(selected.width, selected.height) : "—") })}
                </label>
                <input id="bg-speck" type="range" min={2} max={5000} disabled={speckAuto} value={settings.speckMinPx ?? 100} onChange={(e) => set("speckMinPx", Number(e.target.value))} className="w-full disabled:opacity-40" />
              </div>
            )}
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={settings.fillHoles} onChange={(e) => set("fillHoles", e.target.checked)} />
              <span>
                <span className="font-medium">{t("bgclean.cleanup.fillHoles")}</span>
                <span className="block text-xs text-muted-foreground">{t("bgclean.cleanup.fillHolesNote")}</span>
              </span>
            </label>
            {settings.fillHoles && (
              <div className="space-y-1 pl-6">
                <label className="block text-xs font-medium" htmlFor="bg-hole">
                  {t("bgclean.cleanup.holeMax", { n: settings.holeMaxPx ?? (selected ? defaultHoleMax(selected.width, selected.height) : "—") })}
                </label>
                <input id="bg-hole" type="range" min={1} max={2000} value={settings.holeMaxPx ?? (selected ? defaultHoleMax(selected.width, selected.height) : 50)} onChange={(e) => set("holeMaxPx", Number(e.target.value))} className="w-full" />
              </div>
            )}
            <div>
              <p className="mb-1 text-xs font-medium">{t("bgclean.cleanup.erode")}</p>
              <div className="flex gap-1">
                {([0, 1, 2] as const).map((n) => (
                  <Button key={n} type="button" size="sm" variant={settings.erode === n ? "default" : "outline"} onClick={() => set("erode", n)}>
                    {t(`bgclean.cleanup.erode${n}`)}
                  </Button>
                ))}
              </div>
            </div>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={settings.hardEdges} onChange={(e) => set("hardEdges", e.target.checked)} />
              <span>
                <span className="font-medium">{t("bgclean.cleanup.hardEdges")}</span>
                <span className="block text-xs text-muted-foreground">{t("bgclean.cleanup.hardEdgesNote")}</span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={settings.trim} onChange={(e) => set("trim", e.target.checked)} />
              <span>
                <span className="font-medium">{t("bgclean.cleanup.trim")}</span>
                <span className="block text-xs text-muted-foreground">{t("bgclean.cleanup.trimNote")}</span>
              </span>
            </label>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{t("bgclean.preview.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">{t("bgclean.localNote")}</p>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">
                <span className="text-xs">{t("bgclean.preview.zoom", { n: zoom })}</span>
                <input type="range" min={100} max={400} step={25} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label={t("bgclean.preview.zoom", { n: zoom })} />
              </label>
              <div className="flex items-center gap-1">
                {(["checker", "white", "black", "shirt"] as const).map((b) => (
                  <Button key={b} type="button" size="sm" variant={backdrop === b ? "default" : "outline"} onClick={() => setBackdrop(b)}>
                    {b === "checker" ? t("bgclean.preview.bgChecker") : b === "white" ? t("bgclean.preview.bgWhite") : b === "black" ? t("bgclean.preview.bgBlack") : t("bgclean.preview.bgShirt")}
                  </Button>
                ))}
                <input type="color" value={shirt} onChange={(e) => { setShirt(e.target.value); setBackdrop("shirt"); }} aria-label={t("bgclean.preview.shirtColor")} className="h-8 w-8 cursor-pointer rounded border bg-transparent p-0" />
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} />
                {t("bgclean.preview.overlay")}
              </label>
            </div>
            {picking && <p className="text-xs font-medium text-primary">{t("bgclean.preview.pickHint")}</p>}
            {!selected ? (
              <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">{t("bgclean.preview.empty")}</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <p className="mb-1 text-xs font-medium">{t("bgclean.preview.before")} · {selected.width}×{selected.height}</p>
                  <div ref={paneA} onScroll={() => syncScroll("a")} className="h-[60vh] overflow-auto rounded-lg border bg-muted/30 p-2">
                    {stage("before")}
                  </div>
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium">
                    {t("bgclean.preview.after")}
                    {stats ? ` · ${stats.width}×${stats.height}` : ""}
                    {selected.status === "processing" && <Loader2 className="ml-1 inline size-3 animate-spin" />}
                  </p>
                  <div ref={paneB} onScroll={() => syncScroll("b")} className="h-[60vh] overflow-auto rounded-lg border bg-muted/30 p-2">
                    {selected.outUrl ? stage("after") : <p className="p-6 text-center text-sm text-muted-foreground">{selected.status === "processing" ? t("bgclean.preview.working") : selected.status === "needsAi" ? t("bgclean.mode.autoComplex") : selected.status === "error" ? (selected.error ?? t("bgclean.run.failed")) : t("bgclean.preview.noResult")}</p>}
                  </div>
                </div>
              </div>
            )}
            {stats?.empty && <p className="text-sm text-destructive">{t("bgclean.preview.emptyResult")}</p>}
          </CardContent>
        </Card>

        {selected && stats && (
          <Card>
            <CardHeader>
              <CardTitle>{t("bgclean.stats.title")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p>{t("bgclean.stats.size", { from: `${stats.originalWidth}×${stats.originalHeight}`, to: `${stats.width}×${stats.height}` })}</p>
              <p className="text-muted-foreground">{t("bgclean.stats.trimmedOff", { n: Math.round((1 - (stats.width * stats.height) / (stats.originalWidth * stats.originalHeight)) * 100) })}</p>
              <p>{t("bgclean.stats.specks", { n: stats.specksRemoved, px: stats.speckPixels })}</p>
              {settings.fillHoles && <p>{t("bgclean.stats.holes", { n: stats.holesFilled })}</p>}
              {stats.bgColor && <p>{t("bgclean.stats.bgColor", { color: hex(stats.bgColor) })}</p>}
              <p className="text-muted-foreground">{t("bgclean.stats.mode", { mode: modeLabel(stats.mode) })}</p>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>{t("bgclean.output.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-xs text-muted-foreground">{t("bgclean.output.pngNote")}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={!selected?.outBlob} onClick={() => selected && downloadOne(selected)}>
                <Download />
                {t("bgclean.output.download")}
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={!selected?.outBlob || !selected.sku || !driveConnected || busy === "save"} onClick={() => void saveToSku()}>
                {busy === "save" ? <Loader2 className="animate-spin" /> : <Save />}
                {busy === "save" ? t("bgclean.output.saving") : t("bgclean.output.saveToSku")}
              </Button>
            </div>
            {selected?.sku && selected.outBlob && <p className="text-xs text-muted-foreground">{t("bgclean.output.saveHint", { name: cleanFileName(selected.name) })}</p>}
            {selected && !selected.sku && <p className="text-xs text-muted-foreground">{t("bgclean.output.noSku")}</p>}
            {selected?.sku && !driveConnected && <p className="text-xs text-muted-foreground">{t("bgclean.output.noDrive")}</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
